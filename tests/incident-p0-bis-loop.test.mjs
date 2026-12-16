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

function writeReport(taskId, humanRequired, mission) {
    fs.writeFileSync(path.join(autopilotDir, 'reports', `${taskId}.json`), JSON.stringify({
        taskId, reportType: 'integration', sha: 'abc1234', verdict: 'NON_VERIFIED',
        timestamp: new Date().toISOString(), humanRequired, mission
    }, null, 2));
}

// ── Scénario ────────────────────────────────────────────────────────────────
console.log('=== P0-BIS: boucle opérationnelle (bac à sable isolé) ===\n');

// A. Rapport nécessitant une décision humaine.
writeReport('test-p0bis-001', true, 'Terminer la quete de test sans toucher aux prix');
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
assert(prompt1.includes('Terminer la quete de test sans toucher aux prix'), 'D: la mission du rapport est transportée jusqu au prompt de dispatch');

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

// F4. Réponse humaine arrivant par le service de liaison ChatGPT (4187),
// pas par GitHub : doit être récupérée, associée au taskId et déclencher la reprise.
// Le faux service tourne dans SON processus (le test est bloqué pendant le cycle).
const inboxFile = path.join(sandbox, 'inbox.json');
const portFile = path.join(sandbox, 'inbox-port.txt');
fs.writeFileSync(inboxFile, '[]');
const fakeService = path.join(sandbox, 'fake-inbox-service.mjs');
fs.writeFileSync(fakeService, `
import fs from 'node:fs';
import http from 'node:http';
const [portFile, inboxFile] = process.argv.slice(2);
const server = http.createServer((req, res) => {
    if (req.url === '/chatgpt/messages' && req.headers.authorization === 'Bearer test-token') {
        const messages = JSON.parse(fs.readFileSync(inboxFile, 'utf8'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ total: messages.length, messages }));
    } else { res.writeHead(401); res.end('{}'); }
});
server.listen(0, '127.0.0.1', () => fs.writeFileSync(portFile, String(server.address().port)));
`);
const { spawn } = await import('node:child_process');
const serviceProc = spawn(process.execPath, [fakeService, portFile, inboxFile], { stdio: 'ignore' });
for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise(r => setTimeout(r, 100));
const servicePort = fs.readFileSync(portFile, 'utf8').trim();

const tokenFile = path.join(sandbox, 'service-token.json');
fs.writeFileSync(tokenFile, JSON.stringify({ authToken: 'test-token' }));
const cfg = JSON.parse(fs.readFileSync(path.join(autopilotDir, 'config.json'), 'utf8'));
cfg.humanChannel.chatgptService = { enabled: true, baseUrl: `http://127.0.0.1:${servicePort}`, tokenFile };
fs.writeFileSync(path.join(autopilotDir, 'config.json'), JSON.stringify(cfg, null, 2));

writeReport('test-p0bis-004', true);
runLoop();
fs.writeFileSync(inboxFile, JSON.stringify([{
    messageId: 'msg-1',
    receivedAt: new Date(Date.now() + 5000).toISOString(),
    conversationId: 'conv-1',
    textPreview: 'HUMAN_RESPONSE taskId=test-p0bis-004 decision=APPROVE instruction=suite via chatgpt'
}]));
runLoop();
assert(readState().current === 'resumed', `F4: reprise après réponse ChatGPT (obtenu: ${readState().current})`);
assert(readSignal('test-p0bis-004').handledBy === 'human-approved-resume', 'F4: signal consommé par la reprise approuvée');
const prompt4 = fs.readFileSync(path.join(sandbox, 'dispatch-received-test-p0bis-004.txt'), 'utf8');
assert(prompt4.includes('suite via chatgpt'), 'F4: la consigne ChatGPT est transmise à la tâche OpenCode');

// F5. Service de liaison injoignable : jamais fatal, cycle sans crash.
serviceProc.kill();
cfg.humanChannel.chatgptService = { enabled: true, baseUrl: 'http://127.0.0.1:1', tokenFile };
fs.writeFileSync(path.join(autopilotDir, 'config.json'), JSON.stringify(cfg, null, 2));
writeReport('test-p0bis-005', true);
runLoop();
assert(readState().current === 'waiting_for_human', `F5: service injoignable => attente propre sans crash (obtenu: ${readState().current})`);

// G. Rapport invalide + répertoires absents : jamais de crash, jamais de transition.
const stateBeforeG = readState().current;
fs.rmSync(path.join(autopilotDir, 'runs'), { recursive: true, force: true });
fs.rmSync(path.join(autopilotDir, 'reports'), { recursive: true, force: true });
fs.mkdirSync(path.join(autopilotDir, 'reports'), { recursive: true });
fs.writeFileSync(path.join(autopilotDir, 'reports', 'invalid.json'), '{ pas du json');
runLoop();
assert(fs.existsSync(path.join(autopilotDir, 'runs')), 'G: répertoire runs recréé');
assert(readState().current === stateBeforeG, `G: état inchangé quel que soit l'état valide précédent (obtenu: ${readState().current})`);

// H1. Garde anti-double-exécution : répéter une transition déjà satisfaite est un no-op.
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'state-machine.mjs'), 'block'], {
    cwd: sandbox, encoding: 'utf8', env: { ...process.env, AUTOPILOT_ROOT: sandbox }
});
const historyAfterFirstBlock = readState().history.length;
assert(readState().current === 'blocked', `H1: état terminal blocked atteint (obtenu: ${readState().current})`);
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'state-machine.mjs'), 'block'], {
    cwd: sandbox, encoding: 'utf8', env: { ...process.env, AUTOPILOT_ROOT: sandbox }
});
assert(readState().history.length === historyAfterFirstBlock, 'H1: aucun historique ajouté sur transition répétée (pas de double exécution)');

// H2. Transition invalide depuis un état terminal : refusée, état inchangé.
let refused = false;
try {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'state-machine.mjs'), 'start'], {
        cwd: sandbox, encoding: 'utf8', env: { ...process.env, AUTOPILOT_ROOT: sandbox }
    });
} catch { refused = true; }
assert(refused, 'H2: start refusé depuis blocked');
assert(readState().current === 'blocked', 'H2: état toujours blocked après refus');

// H3. Redémarrage : relire l'état deux fois donne exactement le même contenu (aucune mutation).
const snapshot1 = fs.readFileSync(path.join(autopilotDir, 'state.json'), 'utf8');
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'state-machine.mjs'), 'status'], {
    cwd: sandbox, encoding: 'utf8', env: { ...process.env, AUTOPILOT_ROOT: sandbox }
});
assert(fs.readFileSync(path.join(autopilotDir, 'state.json'), 'utf8') === snapshot1, 'H3: redémarrage sans perte ni mutation de l\'état');

// Nettoyage.
if (failures > 0) {
    console.log('\n--- journal (debug) ---');
    try { console.log(fs.readFileSync(path.join(autopilotDir, 'journal.jsonl'), 'utf8').split('\n').slice(-15).join('\n')); } catch { /* absent */ }
}
fs.rmSync(sandbox, { recursive: true, force: true });

console.log(`\n=== ${failures === 0 ? 'P0-BIS ISOLATED TEST: SUCCESS' : `P0-BIS ISOLATED TEST: ${failures} FAILURE(S)`} ===`);
process.exit(failures === 0 ? 0 : 1);
