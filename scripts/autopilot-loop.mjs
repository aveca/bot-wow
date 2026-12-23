#!/usr/bin/env node
/**
 * autopilot-loop.mjs
 *
 * Cycle opérationnel de la boucle Factory x OpenCode x humain (P0-BIS).
 *
 * Un cycle :
 *   1. détection des rapports          (scripts/detect-new-report.mjs)
 *   2. pour chaque signal en attente :
 *      QUEUED -> RUNNING -> REPORT_RECEIVED -> AI_ANALYSIS
 *      - analyse IA optionnelle (commande externe) ou décision déterministe
 *      - AUTONOMOUS_CONTINUATION : lance une vraie tâche OpenCode et vérifie son ACK
 *      - WAITING_FOR_HUMAN       : publie la question sur le canal humain GitHub,
 *                                  lit la réponse réelle, l'associe au taskId
 *      - HUMAN_RESPONSE_RECEIVED -> RESUME_PENDING -> dispatch -> RESUMED (ACK)
 *      - BLOCKED en cas d'échec, avec preuve.
 *   3. persistance : chaque transition est écrite dans .ai/autopilot/state.json,
 *      chaque signal consommé dans .ai/autopilot/runs/signal-<taskId>.json,
 *      chaque cycle résumé dans .ai/autopilot/runs/cycle-<ts>.json.
 *
 * Usage :
 *   node scripts/autopilot-loop.mjs [--once|--watch] [--interval <ms>]
 *
 * Env : AUTOPILOT_ROOT (racine alternative pour les tests isolés)
 *
 * Aucun secret n'est lu ni écrit ici. gh utilise l'authentification existante.
 * Le silence n'est jamais interprété comme une autorisation : sans canal humain
 * configuré, WAITING_FOR_HUMAN devient BLOCKED.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

const ROOT = process.env.AUTOPILOT_ROOT
    ? path.resolve(process.env.AUTOPILOT_ROOT)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const AI_DIR = path.join(ROOT, '.ai');
const AUTOPILOT_DIR = path.join(AI_DIR, 'autopilot');
const RUNS_DIR = path.join(AUTOPILOT_DIR, 'runs');
const REPORTS_DIR = path.join(AUTOPILOT_DIR, 'reports');
const STATE_PATH = path.join(AUTOPILOT_DIR, 'state.json');
const PROCESSED_PATH = path.join(AUTOPILOT_DIR, 'processed.json');
const CONFIG_PATH = path.join(AUTOPILOT_DIR, 'config.json');

const TERMINAL_STATES = ['resumed', 'completed', 'blocked'];

// ── Utilitaires ──────────────────────────────────────────────────────────────
function ensureDirs() {
    for (const dir of [RUNS_DIR, REPORTS_DIR]) {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }
}

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return fallback; }
}

function writeJson(file, value) {
    fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function loadConfig() {
    const defaults = {
        humanChannel: { repo: 'aveca/bot-wow', issue: null, allowedLogins: ['aveca'] },
        dispatch: {
            command: 'opencode',
            args: ['run'],
            promptVia: 'arg',
            timeoutMs: 600000,
            cwd: null,
            ackFileTemplate: null
        },
        aiAnalyze: { enabled: false, command: 'opencode', args: ['run'], timeoutMs: 600000 },
        defaultResumeInstruction:
            "Poursuis et termine la tâche décrite par le rapport, puis publie un marqueur final " +
            "dans .ai/autopilot/reports/ (JSON avec taskId, reportType, verdict, humanRequired=false).",
        maxSignalsPerCycle: 3
    };
    const cfg = readJson(CONFIG_PATH, {});
    return {
        ...defaults,
        ...cfg,
        humanChannel: { ...defaults.humanChannel, ...(cfg.humanChannel || {}) },
        dispatch: { ...defaults.dispatch, ...(cfg.dispatch || {}) },
        aiAnalyze: { ...defaults.aiAnalyze, ...(cfg.aiAnalyze || {}) }
    };
}

function nowIso() { return new Date().toISOString(); }

function journal(event, data = {}) {
    try {
        fs.appendFileSync(path.join(AUTOPILOT_DIR, 'journal.jsonl'),
            JSON.stringify({ at: nowIso(), event, ...data }) + '\n');
    } catch { /* best effort */ }
}

function runNode(args, opts = {}) {
    return spawnSync(process.execPath, args, { encoding: 'utf8', env: process.env, ...opts });
}

// ── Machine à états (via scripts/state-machine.mjs) ──────────────────────────
function stateMachine(transition, extraArgs = []) {
    const res = runNode([path.join(SCRIPTS_DIR, 'state-machine.mjs'), transition, ...extraArgs]);
    const output = `${res.stdout || ''}${res.stderr || ''}`.trim();
    if (res.status !== 0) {
        throw new Error(`state-machine ${transition} a échoué (code ${res.status}): ${output.slice(0, 400)}`);
    }
    return output;
}

function readState() {
    return readJson(STATE_PATH, { current: 'queued', taskId: null, history: [], metadata: {} });
}

function resetStateForTask(taskId) {
    const fresh = {
        current: 'queued',
        history: [],
        lastTransition: nowIso(),
        taskId,
        metadata: { resetAt: nowIso(), reason: 'nouvelle tâche (état précédent terminal)' }
    };
    writeJson(STATE_PATH, fresh);
}

function updateStateMetadata(patch) {
    const state = readState();
    state.metadata = { ...(state.metadata || {}), ...patch };
    writeJson(STATE_PATH, state);
}

// ── Signaux ─────────────────────────────────────────────────────────────────
function listPendingSignals() {
    if (!fs.existsSync(RUNS_DIR)) return [];
    return fs.readdirSync(RUNS_DIR)
        .filter(f => f.startsWith('signal-') && f.endsWith('.json'))
        .map(f => path.join(RUNS_DIR, f))
        .map(file => ({ file, signal: readJson(file, null) }))
        .filter(({ signal }) => signal && signal.handled === false);
}

function consumeSignal(signalFile, signal, by, evidence) {
    const updated = {
        ...signal,
        handled: true,
        handledAt: nowIso(),
        handledBy: by,
        evidence
    };
    writeJson(signalFile, updated);
    // Persister la consommation dans l'index : même si le fichier signal est
    // perdu (nettoyage, redémarrage), le détecteur ne le régénérera jamais.
    try {
        const processed = readJson(PROCESSED_PATH, { reports: {} });
        for (const entry of Object.values(processed.reports || {})) {
            if (entry.taskId === signal.taskId) {
                entry.consumedAt = updated.handledAt;
                entry.consumedBy = by;
            }
        }
        writeJson(PROCESSED_PATH, processed);
    } catch (err) {
        journal('processed_index_update_failed', { taskId: signal.taskId, error: err.message });
    }
    journal('signal_consumed', { taskId: signal.taskId, by, evidence });
}

// ── Canal humain (GitHub) ────────────────────────────────────────────────────
function ghCmd(cfg, args, opts = {}) {
    const configured = cfg.humanChannel.ghCommand;
    const [cmd, ...baseArgs] = Array.isArray(configured) ? configured : [configured || 'gh'];
    return execFileSync(cmd, [...baseArgs, ...args], { encoding: 'utf8', timeout: 60000, ...opts }).trim();
}

function postHumanQuestion(cfg, taskId, signal) {
    const { repo, issue } = cfg.humanChannel;
    if (!issue) return { posted: false, reason: 'humanChannel.issue non configuré' };
    const bodyFile = path.join(RUNS_DIR, `question-${taskId}.md`);
    const body = [
        `### Décision propriétaire requise — tâche \`${taskId}\``,
        '',
        `**Rapport** : ${signal.reportType} · **Verdict** : ${signal.verdict} · **SHA** : ${signal.sha || 'n/a'}`,
        '',
        'Pour répondre, commentez cette issue avec une ligne au format :',
        '',
        '```text',
        `HUMAN_RESPONSE taskId=${taskId} decision=APPROVE|DENY instruction=<ce que je veux>`,
        '```',
        '',
        'Sans réponse explicite, la boucle reste en attente (le silence n\'est jamais une autorisation).',
        '',
        `*Question émise par autopilot-loop le ${nowIso()}*`
    ].join('\n');
    fs.writeFileSync(bodyFile, body);
    ghCmd(cfg, ['issue', 'comment', String(issue), '--repo', repo, '--body-file', bodyFile]);
    return { posted: true, at: nowIso(), issue, repo, taskId };
}

function parseHumanResponses(cfg, taskId, sinceIso) {
    const { repo, issue, allowedLogins } = cfg.humanChannel;
    const responses = [];
    if (issue) {
        const raw = ghCmd(cfg, ['issue', 'view', String(issue), '--repo', repo, '--json', 'comments']);
        const comments = (JSON.parse(raw).comments || []);
        for (const c of comments) {
            const body = c.body || '';
            // La réponse doit commencer par le marqueur HUMAN_RESPONSE et ne jamais
            // être la question elle-même (elle contient le format en exemple).
            if (!/^\s*HUMAN_RESPONSE\s/m.test(body)) continue;
            if (body.includes('Question émise par autopilot-loop')) continue;
            const login = c.author && c.author.login;
            if (!allowedLogins.includes(login)) continue;
            if (sinceIso && new Date(c.createdAt) <= new Date(sinceIso)) continue;
            const parsed = parseResponseBody(body);
            if (parsed.taskId !== taskId) continue;
            responses.push({ ...parsed, author: login, createdAt: c.createdAt, url: c.url || null, source: 'github' });
        }
    }
    responses.push(...parseChatgptInbox(cfg, taskId, sinceIso));
    return responses.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

function parseResponseBody(body) {
    const taskId = (body.match(/taskId\s*[=:]\s*["'`]?([A-Za-z0-9._-]+)/) || [])[1];
    const decision = ((body.match(/decision\s*[=:]\s*["'`]?(APPROVE|DENY)/i) || [])[1] || '').toUpperCase();
    const instruction = (body.match(/instruction\s*[=:]\s*(.+)/) || [])[1] || null;
    return { taskId, decision, instruction };
}

// Réponses humaines arrivées par le service de liaison ChatGPT (port 4187).
// Le jeton n'est jamais journalisé ; le service injoignable n'est jamais fatal.
function parseChatgptInbox(cfg, taskId, sinceIso) {
    const svc = cfg.humanChannel.chatgptService;
    if (!svc || !svc.enabled) return [];
    try {
        const token = svc.tokenFile ? (readJson(svc.tokenFile, {}).authToken || null) : null;
        const url = new URL((svc.baseUrl || 'http://127.0.0.1:4187') + '/chatgpt/messages');
        // Requête HTTP synchrone via un petit processus Node : le jeton passe par
        // l'environnement (jamais en argument de commande, jamais journalisé).
        const script = `
            const http = require('http');
            const req = http.get({ hostname: ${JSON.stringify(url.hostname)}, port: ${JSON.stringify(url.port)}, path: '/chatgpt/messages', headers: { Authorization: 'Bearer ' + (process.env.P0TER_BRIDGE_TOKEN || '') }, timeout: 5000 }, r => {
                let d = ''; r.on('data', c => d += c); r.on('end', () => process.stdout.write(d));
            });
            req.on('error', e => { process.stderr.write(String(e.message)); process.exit(1); });
            req.on('timeout', () => { req.destroy(); process.exit(2); });
        `;
        const res = spawnSync(process.execPath, ['-e', script], {
            encoding: 'utf8', timeout: 15000,
            env: { ...process.env, P0TER_BRIDGE_TOKEN: token || '' }
        });
        if (res.status !== 0) throw new Error((res.stderr || 'service 4187 injoignable').trim().slice(0, 120));
        const messages = (JSON.parse(res.stdout).messages || []);
        const out = [];
        for (const m of messages) {
            const text = m.textPreview || '';
            if (!/^\s*HUMAN_RESPONSE\s/m.test(text)) continue;
            if (sinceIso && m.receivedAt && new Date(m.receivedAt) <= new Date(sinceIso)) continue;
            const parsed = parseResponseBody(text);
            if (parsed.taskId !== taskId) continue;
            out.push({ ...parsed, author: 'chatgpt-owner', createdAt: m.receivedAt, url: null, source: 'chatgpt-4187', messageId: m.messageId });
        }
        return out;
    } catch (err) {
        journal('chatgpt_inbox_unavailable', { taskId, error: String(err.message).slice(0, 120) });
        return [];
    }
}

// ── Dispatch OpenCode ───────────────────────────────────────────────────────
function buildResumePrompt(cfg, taskId, signal, response, instruction) {
    const ackLine = cfg.dispatch.ackFileTemplate
        ? `Avant de terminer, écris le fichier ACK ${cfg.dispatch.ackFileTemplate.replace('{taskId}', taskId)} avec le contenu {"taskId":"${taskId}","ack":true}.`
        : '';
    return [
        `Reprise de la tâche autonome ${taskId} (Factory x OpenCode).`,
        `Rapport détecté: ${JSON.stringify({ reportType: signal.reportType, sha: signal.sha, verdict: signal.verdict, humanRequired: signal.humanRequired })}`,
        signal.mission ? `Mission (cahier des charges du rapport): ${signal.mission}` : '',
        response ? `Réponse humaine (${response.author}): decision=${response.decision}${response.instruction ? ` instruction=${response.instruction}` : ''}` : 'Continuation autonome autorisée (aucune décision humaine requise).',
        `Consigne: ${instruction}`,
        ackLine,
        'Travaille uniquement dans le périmètre décrit. Ne touche à aucun prix, paiement, secret ou déploiement.'
    ].filter(Boolean).join('\n');
}

function dispatchTask(cfg, taskId, prompt) {
    const d = cfg.dispatch;
    const logFile = path.join(RUNS_DIR, `resume-${taskId}-${Date.now()}.log`);
    const args = [...d.args];
    if (d.promptVia === 'arg') args.push(prompt);
    const startedAt = nowIso();
    const res = spawnSync(d.command, args, {
        encoding: 'utf8',
        timeout: d.timeoutMs,
        cwd: d.cwd ? path.resolve(ROOT, d.cwd) : ROOT,
        env: process.env,
        input: d.promptVia === 'stdin' ? prompt : undefined
    });
    const output = `$ ${d.command} ${d.args.join(' ')} <prompt>\n--- started ${startedAt} ---\n${res.stdout || ''}\n${res.stderr || ''}\n--- exit ${res.status} ${res.error ? res.error.message : ''} ---`;
    fs.writeFileSync(logFile, output);

    const ackFile = d.ackFileTemplate
        ? path.resolve(ROOT, d.ackFileTemplate.replace('{taskId}', taskId))
        : null;
    const ack = res.status === 0 && (!ackFile || fs.existsSync(ackFile));
    return { ack, exitCode: res.status, logFile, ackFile, error: res.error ? res.error.message : null };
}

function aiAnalyze(cfg, taskId, signal) {
    if (!cfg.aiAnalyze.enabled) {
        return { mode: 'deterministic', decision: signal.humanRequired ? 'WAIT_HUMAN' : 'AUTO_CONTINUE' };
    }
    const decisionFile = path.join(RUNS_DIR, `analysis-${taskId}.json`);
    try { fs.unlinkSync(decisionFile); } catch { /* absent */ }
    const prompt = [
        `Analyse du rapport OpenCode ${taskId}: ${JSON.stringify(signal)}`,
        `Écris ta décision dans ${decisionFile} au format {"decision":"WAIT_HUMAN|AUTO_CONTINUE","reason":"..."}.`,
        'WAIT_HUMAN si une décision du propriétaire est nécessaire, AUTO_CONTINUE si la poursuite est sûre et autorisée.',
        'Ne fais rien d\'autre.'
    ].join('\n');
    const a = cfg.aiAnalyze;
    const args = [...a.args];
    if ((a.promptVia || 'arg') === 'arg') args.push(prompt);
    const res = spawnSync(a.command, args, { encoding: 'utf8', timeout: a.timeoutMs, cwd: ROOT, env: process.env, input: (a.promptVia === 'stdin') ? prompt : undefined });
    const decision = readJson(decisionFile, null);
    if (decision && ['WAIT_HUMAN', 'AUTO_CONTINUE'].includes(decision.decision)) {
        return { mode: 'ai', decision: decision.decision, reason: decision.reason || null, exitCode: res.status };
    }
    journal('ai_analysis_failed', { taskId, exitCode: res.status, error: res.error ? res.error.message : null });
    return { mode: 'deterministic-fallback', decision: signal.humanRequired ? 'WAIT_HUMAN' : 'AUTO_CONTINUE' };
}

// ── Traitement d'un signal ─────────────────────────────────────────────────
function finishResume(cfg, taskId, signal, file, response) {
    const instruction = response && response.instruction ? response.instruction : cfg.defaultResumeInstruction;
    if (readState().current === 'human_response_received') stateMachine('resume');
    const dispatch = dispatchTask(cfg, taskId, buildResumePrompt(cfg, taskId, signal, response, instruction));
    updateStateMetadata({ dispatch });
    if (!dispatch.ack) {
        stateMachine('block');
        consumeSignal(file, signal, 'blocked-dispatch-failed', dispatch);
        return { taskId, outcome: 'blocked', detail: `dispatch sans ACK (exit ${dispatch.exitCode}) log=${dispatch.logFile}` };
    }
    stateMachine('resumed');
    consumeSignal(file, signal, response ? 'human-approved-resume' : 'autonomous-continuation', dispatch);
    return { taskId, outcome: response ? 'human_resumed' : 'autonomous_resumed', detail: dispatch.logFile };
}

function handleWaiting(cfg, taskId, signal, file) {
    const state = readState();
    // Réutilise la question déjà posée : jamais de re-post à chaque cycle.
    let question = state.metadata && state.metadata.question;
    if (!question || question.taskId !== taskId) {
        question = postHumanQuestion(cfg, taskId, signal);
        if (!question.posted) {
            stateMachine('block');
            const evidence = { reason: 'canal humain indisponible', detail: question.reason };
            consumeSignal(file, signal, 'blocked-no-human-channel', evidence);
            return { taskId, outcome: 'blocked', detail: question.reason };
        }
        updateStateMetadata({ question });
        journal('waiting_for_human', { taskId, issue: question.issue });
    }
    const responses = parseHumanResponses(cfg, taskId, question.at);
    if (responses.length === 0) {
        return { taskId, outcome: 'waiting_for_human', detail: `question postée sur ${question.repo}#${question.issue}` };
    }
    const response = responses[responses.length - 1];
    updateStateMetadata({ humanResponse: response });
    stateMachine('humanResponse');
    journal('human_response_received', { taskId, decision: response.decision, author: response.author });
    if (response.decision !== 'APPROVE') {
        stateMachine('block');
        consumeSignal(file, signal, 'blocked-by-human', { response });
        return { taskId, outcome: 'blocked', detail: `décision humaine: ${response.decision}` };
    }
    return finishResume(cfg, taskId, signal, file, response);
}

function processSignal(cfg, signalEntry) {
    const { file, signal } = signalEntry;
    const taskId = signal.taskId;

    // Garde : ne jamais reprendre sur la mauvaise tâche.
    let state = readState();
    if (state.taskId && state.taskId !== taskId && !TERMINAL_STATES.includes(state.current)) {
        return { taskId, outcome: 'skipped_busy', detail: `état actif sur ${state.taskId} (${state.current})` };
    }
    if (TERMINAL_STATES.includes(state.current) || (state.taskId && state.taskId !== taskId)) {
        resetStateForTask(taskId);
    }

    try {
        state = readState();

        // Reprise après interruption : repartir de l'état persisté, pas de zéro.
        if (state.taskId === taskId && state.current === 'waiting_for_human') {
            return handleWaiting(cfg, taskId, signal, file);
        }
        if (state.taskId === taskId && ['human_response_received', 'resume_pending'].includes(state.current)) {
            const response = (state.metadata && state.metadata.humanResponse) || null;
            if (state.current === 'resume_pending') {
                // déjà prêt : dispatch direct
                return finishResume(cfg, taskId, signal, file, response);
            }
            return finishResume(cfg, taskId, signal, file, response);
        }
        if (state.taskId === taskId && state.current === 'autonomous_continuation') {
            return finishResume(cfg, taskId, signal, file, null);
        }

        if (readState().current === 'queued') stateMachine('start', ['--task', taskId]);
        stateMachine('report');
        stateMachine('analyze');

        const analysis = aiAnalyze(cfg, taskId, signal);
        updateStateMetadata({ analysis });

        if (analysis.decision === 'WAIT_HUMAN') {
            stateMachine('waitHuman');
            return handleWaiting(cfg, taskId, signal, file);
        }

        // Continuation autonome.
        stateMachine('continueAuto');
        return finishResume(cfg, taskId, signal, file, null);
    } catch (err) {
        journal('cycle_error', { taskId, error: err.message });
        return { taskId, outcome: 'error', detail: err.message };
    }
}

// ── Verrou d'instance unique ─────────────────────────────────────────────────
// Empêche deux instances concurrentes (tâche planifiée + manuelle) de traiter
// le même signal deux fois. Un verrou orphelin (processus mort) est repris.
const LOCK_PATH = path.join(AUTOPILOT_DIR, 'loop.lock');

function acquireLock() {
    if (fs.existsSync(LOCK_PATH)) {
        let lock = null;
        try { lock = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8').replace(/^\uFEFF/, '')); } catch { /* illisible = orphelin */ }
        if (lock && lock.pid) {
            let alive = false;
            try { process.kill(lock.pid, 0); alive = true; } catch { /* mort */ }
            if (alive) return { acquired: false, holder: lock };
        }
    }
    fs.writeFileSync(LOCK_PATH, JSON.stringify({ pid: process.pid, at: nowIso() }));
    return { acquired: true };
}

function releaseLock() {
    try {
        const lock = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
        if (lock.pid === process.pid) fs.unlinkSync(LOCK_PATH);
    } catch { /* rien à libérer */ }
}

process.on('exit', releaseLock);

// ── Cycle ───────────────────────────────────────────────────────────────────
function cycle(cfg) {
    const lock = acquireLock();
    if (!lock.acquired) {
        journal('cycle_locked', { holder: lock.holder });
        return { at: nowIso(), locked: true, holder: lock.holder, detected: 0, results: [] };
    }
    try {
        return cycleUnlocked(cfg);
    } finally {
        releaseLock();
    }
}

function cycleUnlocked(cfg) {
    ensureDirs();
    const summary = { at: nowIso(), detected: 0, results: [] };

    const det = runNode([path.join(SCRIPTS_DIR, 'detect-new-report.mjs')]);
    summary.detectionExit = det.status;
    if (det.status !== 0) {
        summary.error = `detect-new-report a échoué (code ${det.status}): ${(det.stderr || '').slice(0, 300)}`;
    }

    const pending = listPendingSignals().slice(0, cfg.maxSignalsPerCycle);
    summary.detected = pending.length;
    for (const entry of pending) {
        summary.results.push(processSignal(cfg, entry));
    }

    const file = path.join(RUNS_DIR, `cycle-${Date.now()}.json`);
    writeJson(file, summary);
    return summary;
}

// ── CLI ────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const watch = args.includes('--watch');
const intervalIdx = args.indexOf('--interval');
const intervalMs = intervalIdx >= 0 ? Number(args[intervalIdx + 1]) : 120000;
const cfg = loadConfig();

if (watch) {
    console.log(`autopilot-loop --watch (intervalle ${intervalMs} ms)`);
    const tick = () => {
        const s = cycle(cfg);
        console.log(`[${s.at}] signaux traités: ${s.detected}`, JSON.stringify(s.results));
    };
    tick();
    setInterval(tick, intervalMs);
} else {
    const s = cycle(cfg);
    console.log(JSON.stringify(s, null, 2));
    process.exit(0);
}
