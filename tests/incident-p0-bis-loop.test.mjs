#!/usr/bin/env node
/**
 * tests/incident-p0-bis-loop.test.mjs
 *
 * Test unitaire isolé de la boucle P0-BIS (scripts/autopilot-loop.mjs).
 * Tout s'exécute dans un bac à sable (AUTOPILOT_ROOT) : aucun fichier réel
 * de coordination n'est touché, aucun réseau, aucun LLM.
 *
 * Le dispatch OpenCode est remplacé par un vrai processus Node qui écrit
 * un fichier ACK (le mécanisme ACK est donc réellement testé : code de
 * sortie + fichier de preuve). Le canal humain GitHub est remplacé par un
 * faux `gh` (vrai processus) qui lit/écrit un magasin JSON local.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOOP = path.join(ROOT, 'scripts', 'autopilot-loop.mjs');

let failures = 0;
function assert(condition, message) {
    if (!condition) {
        console.error(`FAIL: ${message}`);
        failures++;
    } else {
        console.log(`PASS: ${message}`);
    }
}

// ── Bac à sable ──────────────────────────────────────────────────────────────
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot-p0bis-'));
const autopilotDir = path.join(sandbox, '.ai', 'autopilot');
fs.mkdirSync(path.join(autopilotDir, 'reports'), { recursive: true });
fs.mkdirSync(path.join(autopilotDir, 'runs'), { recursive: true });
fs.mkdirSync(path.join(sandbox, 'agents'), { recursive: true });
for (const f of ['PROJECT_STATE.md', path.join('agents', 'tasks.md'), path.join('agents', 'locks.md')]) {
    fs.copyFileSync(path.join(ROOT, f), path.join(sandbox, f));
}

// Faux gh : 'issue view' lit le magasin, 'issue comment' y ajoute la question.
const channelStore = path.join(sandbox, 'human-channel.json');
fs.writeFileSync(channelStore, JSON.stringify({ comments: [] }));
const fakeGh = path.join(sandbox, 'fake-gh.mjs');
fs.writeFileSync(fakeGh, `
import fs from 'node:fs';
const store = ${JSON.stringify(channelStore)};
const args = process.argv.slice(2);
const data = JSON.parse(fs.readFileSync(store, 'utf8'));
if (args[0] === 'issue' && args[1] === 'view') {
    console.log(JSON.stringify({ comments: data.comments }));
} else if (args[0] === 'issue' && args[1] === 'comment') {
    const bodyFile = args[args.indexOf('--body-file') + 1];
    data.comments.push({
        author: { login: 'factory-runner' },
        body: fs.readFileSync(bodyFile, 'utf8'),
        createdAt: new Date().toISOString()
    });
    fs.writeFileSync(store, JSON.stringify(data, null, 2));
} else if (args[0] === 'issue' && args[1] === 'close') {
    data.closed = true;
    fs.writeFileSync(store, JSON.stringify(data, null, 2));
} else {
    console.error('fake-gh: commande non supportée: ' + args.join(' '));
    process.exit(1);
}
`);

// Faux dispatch : vrai processus, vrai ACK fichier.
const fakeDispatch = path.join(sandbox, 'fake-dispatch.mjs');
fs.writeFileSync(fakeDispatch, `
import fs from 'node:fs';
import path from 'node:path';
const prompt = process.argv[process.argv.length - 1] || '';
const taskId = (prompt.match(/tâche autonome ([A-Za-z0-9._-]+)/) || [])[1] || 'unknown';
const root = process.env.AUTOPILOT_ROOT;
const dir = path.join(root, '.ai', 'autopilot', 'runs');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'ack-' + taskId + '.json'), JSON.stringify({ taskId, ack: true, at: new Date().toISOString() }));
fs.writeFileSync(path.join(root, 'dispatch-received-' + taskId + '.txt'), prompt);
console.log('fake dispatch OK for ' + taskId);
`);

// Config du bac à sable.
fs.writeFileSync(path.join(autopilotDir, 'config.json'), JSON.stringify({
    humanChannel: {
        repo: 'test/repo', issue: 1, allowedLogins: ['aveca'],
        ghCommand: [process.execPath, fakeGh]
    },
    dispatch: {
        command: process.execPath,
        args: [fakeDispatch],
        promptVia: 'arg',
        timeoutMs: 60000,
        ackFileTemplate: '.ai/autopilot/runs/ack-{taskId}.json'
    },
    aiAnalyze: { enabled: false }
}, null, 2));

function runLoop() {
    return execFileSync(process.execPath, [LOOP, '--once'], {
        cwd: sandbox,
        encoding: 'utf8',
        env: { ...process.env, AUTOPILOT_ROOT: sandbox },
        timeout: 120000
    });
}

function readState() {
    return JSON.parse(fs.readFileSync(path.join(autopilotDir, 'state.json'), 'utf8'));
}

function readSignal(taskId) {
    return JSON.parse(fs.readFileSync(path.join(autopilotDir, 'runs', `signal-${taskId}.json`), 'utf8'));
}

function addResponse(taskId, decision, instruction) {
    const store = JSON.parse(fs.readFileSync(channelStore, 'utf8'));
    store.comments.push({
        author: { login: 'aveca' },
        body: `HUMAN_RESPONSE taskId=${taskId} decision=${decision} instruction=${instruction}`,
        createdAt: new Date(Date.now() + 5000).toISOString()
    });
    fs.writeFileSync(channelStore, JSON.stringify(store, null, 2));
}

function writeReport(taskId, humanRequired) {
    fs.writeFileSync(path.join(autopilotDir, 'reports', `${taskId}.json`), JSON.stringify({
        taskId, reportType: 'integration', sha: 'abc1234', verdict: 'NON_VERIFIED',
        timestamp: new Date().toISOString(), humanRequired
    }, null, 2));
}

// ── Scénario ────────────────────────────────────────────────────────────────
console.log('=== P0-BIS: boucle opérationnelle (bac à sable isolé) ===\n');

// A. Rapport nécessitant une décision humaine.
writeReport('test-p0bis-001', true);
runLoop();
let state = readState();
assert(state.current === 'waiting_for_human', `A: état waiting_for_human (obtenu: ${state.current})`);
assert(state.taskId === 'test-p0bis-001', `A: taskId associé correct (obtenu: ${state.taskId})`);
const store1 = JSON.parse(fs.readFileSync(channelStore, 'utf8'));
assert(store1.comments.length === 1, `A: une question postée sur le canal humain (obtenu: ${store1.comments.length})`);

// B. Cycle suivant sans réponse : pas de re-post, toujours en attente.
runLoop();
const store2 = JSON.parse(fs.readFileSync(channelStore, 'utf8'));
assert(store2.comments.length === 1, `B: pas de re-post de la question (obtenu: ${store2.comments.length})`);
assert(readState().current === 'waiting_for_human', 'B: toujours waiting_for_human');

// C. Interruption : signal supprimé -> régénéré au cycle suivant, sans re-post.
fs.unlinkSync(path.join(autopilotDir, 'runs', 'signal-test-p0bis-001.json'));
runLoop();
assert(fs.existsSync(path.join(autopilotDir, 'runs', 'signal-test-p0bis-001.json')), 'C: signal régénéré après interruption');
assert(readSignal('test-p0bis-001').handled === false, 'C: signal régénéré non consommé');
assert(JSON.parse(fs.readFileSync(channelStore, 'utf8')).comments.length === 1, 'C: toujours pas de re-post');

// D. Réponse humaine réelle (magasin du canal) -> reprise réelle + ACK.
addResponse('test-p0bis-001', 'APPROVE', 'termine la tache');
runLoop();
state = readState();
assert(state.current === 'resumed', `D: état resumed après approbation (obtenu: ${state.current})`);
assert(fs.existsSync(path.join(autopilotDir, 'runs', 'ack-test-p0bis-001.json')), 'D: ACK du dispatch présent');
const signal1 = readSignal('test-p0bis-001');
assert(signal1.handled === true && signal1.handledBy === 'human-approved-resume', `D: signal consommé avec preuve (obtenu: ${signal1.handledBy})`);
assert(fs.existsSync(path.join(sandbox, 'dispatch-received-test-p0bis-001.txt')), 'D: la tâche de reprise a bien reçu la consigne');
const prompt1 = fs.readFileSync(path.join(sandbox, 'dispatch-received-test-p0bis-001.txt'), 'utf8');
assert(prompt1.includes('decision=APPROVE') && prompt1.includes('termine la tache'), 'D: la consigne contient la réponse humaine');

// D2. Signal consommé supprimé : il ne doit JAMAIS être régénéré (pas de double exécution).
fs.unlinkSync(path.join(autopilotDir, 'runs', 'signal-test-p0bis-001.json'));
const commentsBefore = JSON.parse(fs.readFileSync(channelStore, 'utf8')).comments.length;
runLoop();
assert(!fs.existsSync(path.join(autopilotDir, 'runs', 'signal-test-p0bis-001.json')), 'D2: signal consommé jamais régénéré');
assert(JSON.parse(fs.readFileSync(channelStore, 'utf8')).comments.length === commentsBefore, 'D2: aucune nouvelle question');

// E. Redémarrage : un nouveau cycle ne rejoue rien et ne duplique rien (persistance).
const dispatchFilesBefore = fs.readdirSync(sandbox).filter(f => f.startsWith('dispatch-received-')).length;
runLoop();
assert(fs.readdirSync(sandbox).filter(f => f.startsWith('dispatch-received-')).length === dispatchFilesBefore, 'E: aucun re-dispatch après redémarrage (état persisté)');
assert(readState().current === 'resumed', 'E: état toujours resumed après redémarrage');

// F. Refus humain -> BLOCKED, signal consommé avec preuve.
writeReport('test-p0bis-002', true);
runLoop();
addResponse('test-p0bis-002', 'DENY', 'ne pas continuer');
runLoop();
assert(readState().current === 'blocked', `F: état blocked après refus (obtenu: ${readState().current})`);
assert(readSignal('test-p0bis-002').handledBy === 'blocked-by-human', 'F: signal consommé avec preuve blocked-by-human');

// F2. Réponse ambiguë (decision inconnue) -> jamais interprétée comme autorisation.
writeReport('test-p0bis-003', true);
runLoop();
addResponse('test-p0bis-003', 'MAYBE', 'peut-être');
runLoop();
assert(readState().current === 'blocked', `F2: réponse ambiguë => blocked, jamais APPROVE (obtenu: ${readState().current})`);
assert(readSignal('test-p0bis-003').handledBy === 'blocked-by-human', 'F2: signal consommé avec preuve blocked-by-human');

// F3. Instance concurrente : verrou vivant -> cycle refusé sans rien exécuter.
fs.writeFileSync(path.join(autopilotDir, 'loop.lock'), JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
const lockedOut = runLoop();
assert(lockedOut.includes('"locked": true'), 'F3: instance concurrente refusée par le verrou');
assert(readState().current === 'blocked', 'F3: état inchangé par l\'instance refusée');
fs.unlinkSync(path.join(autopilotDir, 'loop.lock'));

// G. Rapport invalide + répertoires absents : jamais de crash.
fs.rmSync(path.join(autopilotDir, 'runs'), { recursive: true, force: true });
fs.rmSync(path.join(autopilotDir, 'reports'), { recursive: true, force: true });
fs.writeFileSync(path.join(autopilotDir, 'reports'), ''); // sera recréé en dossier ? non : fichier parasite
fs.rmSync(path.join(autopilotDir, 'reports'), { force: true });
fs.mkdirSync(path.join(autopilotDir, 'reports'), { recursive: true });
fs.writeFileSync(path.join(autopilotDir, 'reports', 'invalid.json'), '{ pas du json');
runLoop();
assert(fs.existsSync(path.join(autopilotDir, 'runs')), 'G: répertoire runs recréé');
assert(readState().current === 'blocked', 'G: état inchangé (pas de crash, pas de transition)');

// H. Garde anti-double-exécution : une transition déjà satisfaite est un no-op.
const historyLen = readState().history.length;
try {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'state-machine.mjs'), 'block'], {
        cwd: sandbox, encoding: 'utf8', env: { ...process.env, AUTOPILOT_ROOT: sandbox }
    });
} catch { /* attendu */ }
assert(readState().history.length === historyLen, 'H: aucun historique ajouté sur transition no-op');

// Nettoyage.
fs.rmSync(sandbox, { recursive: true, force: true });

console.log(`\n=== ${failures === 0 ? 'P0-BIS ISOLATED TEST: SUCCESS' : `P0-BIS ISOLATED TEST: ${failures} FAILURE(S)`} ===`);
process.exit(failures === 0 ? 0 : 1);
