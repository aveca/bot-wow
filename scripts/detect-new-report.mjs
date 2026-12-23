#!/usr/bin/env node
/**
 * detect-new-report.mjs
 *
 * Mécanisme de détection des rapports OpenCode publiés (P0 puis P0-BIS).
 *
 * Détecte les marqueurs de rapport dans .ai/autopilot/reports/,
 * met à jour PROJECT_STATE.md, agents/tasks.md et agents/locks.md,
 * et émet un signal de reprise consommable par scripts/autopilot-loop.mjs.
 *
 * Correctifs P0-BIS :
 *  - répertoires absents créés (reports/, runs/)
 *  - rapports invalides : ignorés avec journalisation, jamais de crash
 *  - doublons : index .ai/autopilot/processed.json (clé taskId:sha)
 *  - reprise après interruption : un signal manquant est régénéré même si
 *    le rapport figure déjà dans PROJECT_STATE.md
 *  - un signal déjà consommé (handled=true) n'est jamais régénéré
 *
 * Usage: node scripts/detect-new-report.mjs
 * Env:   AUTOPILOT_ROOT (racine alternative, pour les tests isolés)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.AUTOPILOT_ROOT
    ? path.resolve(process.env.AUTOPILOT_ROOT)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AI_DIR = path.join(ROOT, '.ai');
const AUTOPILOT_DIR = path.join(AI_DIR, 'autopilot');
const REPORTS_DIR = path.join(AUTOPILOT_DIR, 'reports');
const RUNS_DIR = path.join(AUTOPILOT_DIR, 'runs');
const PROCESSED_PATH = path.join(AUTOPILOT_DIR, 'processed.json');
const JOURNAL_PATH = path.join(AUTOPILOT_DIR, 'journal.jsonl');
const STATE_PATH = path.join(ROOT, 'PROJECT_STATE.md');
const TASKS_PATH = path.join(ROOT, 'agents', 'tasks.md');
const LOCKS_PATH = path.join(ROOT, 'agents', 'locks.md');

function ensureDirs() {
    for (const dir of [REPORTS_DIR, RUNS_DIR]) {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }
}

function loadProcessed() {
    try {
        return JSON.parse(fs.readFileSync(PROCESSED_PATH, 'utf8'));
    } catch {
        return { reports: {} };
    }
}

function saveProcessed(processed) {
    fs.writeFileSync(PROCESSED_PATH, JSON.stringify(processed, null, 2));
}

function journal(entry) {
    try {
        fs.appendFileSync(JOURNAL_PATH, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
    } catch { /* journal best-effort */ }
}

// Validation d'un marqueur : taskId obligatoire, champs normalisés.
function validateMarker(raw, file) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { error: 'le marqueur n\'est pas un objet JSON' };
    }
    if (!raw.taskId || typeof raw.taskId !== 'string' || !/^[A-Za-z0-9._-]+$/.test(raw.taskId)) {
        return { error: 'taskId absent ou invalide' };
    }
    return {
        marker: {
            taskId: raw.taskId,
            reportType: typeof raw.reportType === 'string' ? raw.reportType : 'unknown',
            sha: typeof raw.sha === 'string' ? raw.sha : null,
            verdict: typeof raw.verdict === 'string' ? raw.verdict : 'UNKNOWN',
            timestamp: raw.timestamp ? new Date(raw.timestamp).toISOString() : new Date().toISOString(),
            humanRequired: raw.humanRequired === true,
            // Cahier des charges optionnel : transporte jusqu'au prompt de
            // dispatch sans etre tronque par le journal (borne courte).
            mission: typeof raw.mission === 'string' ? raw.mission.slice(0, 800) : null,
            source: typeof raw.source === 'string' ? raw.source : path.basename(file)
        }
    };
}

function readSignal(taskId) {
    const signalPath = path.join(RUNS_DIR, `signal-${taskId}.json`);
    try {
        return { signalPath, signal: JSON.parse(fs.readFileSync(signalPath, 'utf8')) };
    } catch {
        return { signalPath, signal: null };
    }
}

function updateProjectState(marker) {
    const stateUpdate = `## Prochaine action (rapport OpenCode ${marker.taskId})

**Rapport publié** : ${marker.reportType}
**SHA** : ${marker.sha || 'n/a'}
**Verdict** : ${marker.verdict}
**Date** : ${marker.timestamp}
**Besoin décision humaine** : ${marker.humanRequired ? 'OUI' : 'NON'}

*Détecté par detect-new-report.mjs le ${new Date().toISOString()}*`;

    const existingState = fs.readFileSync(STATE_PATH, 'utf8');
    const stateMarkerRegex = /^## Prochaine action \(rapport OpenCode .+\)$[\s\S]*?(?=^## |\n*$)/m;
    let newStateContent;
    if (stateMarkerRegex.test(existingState)) {
        newStateContent = existingState.replace(stateMarkerRegex, stateUpdate + '\n');
    } else {
        const lines = existingState.split('\n');
        const insertPos = lines.findIndex(line => line.trim() === '## Verite courante');
        const insertionPoint = insertPos >= 0 ? insertPos : lines.length;
        newStateContent = [...lines.slice(0, insertionPoint), '', stateUpdate, '', ...lines.slice(insertionPoint)].join('\n');
    }
    fs.writeFileSync(STATE_PATH, newStateContent);
}

function updateTasks(marker) {
    const tasksContent = fs.existsSync(TASKS_PATH) ? fs.readFileSync(TASKS_PATH, 'utf8') : '';
    if (tasksContent.includes(`| ${marker.taskId} |`)) return false;
    const newTaskRow = `| ${marker.taskId} | rapport OpenCode | Factory V3 | ${marker.humanRequired ? 'main' : 'current'} | waiting | ${marker.timestamp} | awaiting ${marker.humanRequired ? 'human review' : 'autonomous continuation'} |`;
    const taskSectionEnd = tasksContent.indexOf('##');
    const insertArea = taskSectionEnd >= 0 ? tasksContent.slice(0, taskSectionEnd) : tasksContent;
    fs.writeFileSync(TASKS_PATH, insertArea + newTaskRow + '\n' + (tasksContent.slice(taskSectionEnd) || ''));
    return true;
}

function updateLocks(marker) {
    if (!marker.humanRequired || !fs.existsSync(LOCKS_PATH)) return false;
    const locksContent = fs.readFileSync(LOCKS_PATH, 'utf8');
    const lockId = `B-${marker.taskId}-report`;
    if (locksContent.includes(lockId)) return false;
    const newLockLine = `| ${lockId} | Rapport OpenCode ${marker.taskId} nécessite décision propriétaire | pending | Propriétaire |`;
    const headerRow = locksContent.indexOf('| id |');
    if (headerRow >= 0) {
        const afterHeader = locksContent.indexOf('\n', headerRow);
        const insertArea = afterHeader >= 0 ? locksContent.slice(0, afterHeader + 1) : locksContent;
        fs.writeFileSync(LOCKS_PATH, insertArea + newLockLine + '\n' + locksContent.slice(afterHeader + 1));
    } else {
        fs.appendFileSync(LOCKS_PATH, '\n' + newLockLine);
    }
    return true;
}

function emitSignal(marker, reason) {
    const { signalPath, signal } = readSignal(marker.taskId);
    if (signal && signal.handled === true) return { emitted: false, reason: 'signal déjà consommé (handled=true)' };
    if (signal) return { emitted: false, reason: 'signal existant non consommé (en attente)' };
    const newSignal = {
        type: 'report_detected',
        taskId: marker.taskId,
        reportType: marker.reportType,
        sha: marker.sha,
        verdict: marker.verdict,
        humanRequired: marker.humanRequired,
        mission: marker.mission || null,
        timestamp: new Date().toISOString(),
        regenerated: Boolean(signal),
        reason,
        handled: false,
        handledAt: null,
        handledBy: null,
        evidence: null
    };
    fs.writeFileSync(signalPath, JSON.stringify(newSignal, null, 2));
    return { emitted: true, signalPath };
}

function main() {
    console.log('=== detect-new-report.mjs ===');
    ensureDirs();

    const reportFiles = fs.readdirSync(REPORTS_DIR)
        .filter(f => f.endsWith('.json'))
        .map(f => path.join(REPORTS_DIR, f));

    console.log(`Found ${reportFiles.length} report marker(s)`);
    const processed = loadProcessed();
    const summary = { scanned: reportFiles.length, invalid: 0, skipped: 0, newSignals: 0, regenerated: 0 };

    for (const reportFile of reportFiles) {
        const name = path.basename(reportFile);
        console.log(`\nProcessing: ${name}`);
        let raw;
        try {
            // Certains écrivains (PowerShell 5, outils Windows) préfixent un BOM UTF-8 :
            // il doit être retiré avant JSON.parse, sinon un rapport valide est rejeté.
            raw = JSON.parse(fs.readFileSync(reportFile, 'utf8').replace(/^\uFEFF/, ''));
        } catch (err) {
            console.error(`  SKIP invalide: JSON illisible (${err.message})`);
            journal({ event: 'report_invalid', file: name, error: err.message });
            summary.invalid++;
            continue;
        }
        const { marker, error } = validateMarker(raw, reportFile);
        if (error) {
            console.error(`  SKIP invalide: ${error}`);
            journal({ event: 'report_invalid', file: name, error });
            summary.invalid++;
            continue;
        }
        console.log(`  taskId: ${marker.taskId} verdict: ${marker.verdict} humanRequired: ${marker.humanRequired}`);

        const key = `${marker.taskId}:${marker.sha || 'nosha'}`;
        const known = processed.reports[key];
        const { signal } = readSignal(marker.taskId);

        // Déjà traité : on ne réécrit pas les fichiers de coordination.
        // Un signal manquant n'est régénéré QUE s'il n'a jamais été consommé :
        // un signal consommé ne doit jamais revivre (double exécution).
        if (known) {
            if (known.consumedAt) {
                console.log(`  Déjà consommé le ${known.consumedAt} (${known.consumedBy || 'preuve'})`);
                summary.skipped++;
                continue;
            }
            const res = emitSignal(marker, 'régénération après interruption');
            if (res.emitted) {
                console.log(`  ✓ Signal régénéré: ${res.signalPath}`);
                summary.regenerated++;
                journal({ event: 'signal_regenerated', taskId: marker.taskId, key });
            } else {
                console.log(`  Déjà traité: ${res.reason}`);
                summary.skipped++;
            }
            continue;
        }

        // Premier traitement : fichiers de coordination puis signal.
        try {
            updateProjectState(marker);
            updateTasks(marker);
            updateLocks(marker);
            console.log('  ✓ PROJECT_STATE.md / agents mis à jour');
        } catch (err) {
            console.error(`  ERREUR mise à jour coordination: ${err.message}`);
            journal({ event: 'coordination_update_failed', taskId: marker.taskId, error: err.message });
            continue; // pas de signal tant que l'écriture n'a pas réussi
        }

        const res = emitSignal(marker, 'première détection');
        if (res.emitted) {
            console.log(`  ✓ Signal émis: ${res.signalPath}`);
            summary.newSignals++;
        } else {
            console.log(`  Signal non émis: ${res.reason}`);
            summary.skipped++;
        }
        // Index seulement si le signal existe désormais (sinon on retentera).
        const after = readSignal(marker.taskId).signal;
        if (after) {
            processed.reports[key] = {
                taskId: marker.taskId,
                sha: marker.sha,
                firstProcessedAt: new Date().toISOString(),
                signalFile: `signal-${marker.taskId}.json`
            };
            saveProcessed(processed);
        }
        journal({ event: 'report_processed', taskId: marker.taskId, key, signalEmitted: Boolean(after) });
    }

    const signals = fs.existsSync(RUNS_DIR)
        ? fs.readdirSync(RUNS_DIR).filter(f => f.startsWith('signal-'))
        : [];
    console.log('\n=== Detection complete ===');
    console.log(`Reports scanned: ${summary.scanned} | invalides: ${summary.invalid} | déjà traités: ${summary.skipped}`);
    console.log(`Signaux émis: ${summary.newSignals} | régénérés: ${summary.regenerated} | signaux présents: ${signals.length}`);
    console.log('==============================\n');
    process.exit(0);
}

main();
