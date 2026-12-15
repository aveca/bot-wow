#!/usr/bin/env node
/**
 * state-machine.mjs
 *
 * Machine à états persistée pour la coordination Factory-OpenCode.
 *
 * Gère les transitions explicites entre états:
 *   QUEUED → RUNNING → REPORT_RECEIVED → AI_ANALYSIS → (AUTONOMOUS_CONTINUATION | WAITING_FOR_HUMAN)
 *   WAITING_FOR_HUMAN → HUMAN_RESPONSE_RECEIVED → RESUME_PENDING → RESUMED
 *   BLOCKED → COMPLETED
 *
 * Toutes les transitions sont persistées dans .ai/autopilot/state.json
 *
 * Usage: node scripts/state-machine.mjs <transition>
 *   transitions: start, report, analyze, continue, resume, block, complete
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.AUTOPILOT_ROOT
    ? path.resolve(process.env.AUTOPILOT_ROOT)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AI_DIR = path.join(ROOT, '.ai');
const STATE_DIR = path.join(AI_DIR, 'autopilot');
const STATE_PATH = path.join(STATE_DIR, 'state.json');
const LOCKS_PATH = path.join(ROOT, 'agents', 'locks.md');
const TASKS_PATH = path.join(ROOT, 'agents', 'tasks.md');
const PROJECT_STATE_PATH = path.join(ROOT, 'PROJECT_STATE.md');

const STATES = {
    QUEUED: 'queued',
    RUNNING: 'running',
    REPORT_RECEIVED: 'report_received',
    AI_ANALYSIS: 'ai_analysis',
    AUTONOMOUS_CONTINUATION: 'autonomous_continuation',
    WAITING_FOR_HUMAN: 'waiting_for_human',
    HUMAN_RESPONSE_RECEIVED: 'human_response_received',
    RESUME_PENDING: 'resume_pending',
    RESUMED: 'resumed',
    BLOCKED: 'blocked',
    COMPLETED: 'completed'
};

const TRANSITIONS = {
    // From QUEUED
    start: ['queued', 'running'],
    // From RUNNING
    report: 'running',       // → REPORT_RECEIVED (triggered by detect-new-report)
    analyze: 'running',     // → AI_ANALYSIS (manual or auto)
    // From REPORT_RECEIVED
    continueAuto: 'autonomous_continuation', // Si pas de décision humaine nécessaire
    waitHuman: 'waiting_for_human',          // Si décision propriétaire nécessaire
    // From WAITING_FOR_HUMAN
    humanResponse: 'human_response_received', // Quand le propriétaire répond
    // From HUMAN_RESPONSE_RECEIVED
    resume: 'resume_pending',
    // From RESUME_PENDING
    resumed: 'resumed',
    // From any state
    block: 'blocked',
    complete: 'completed'
};

// États autorisés en entrée pour chaque transition (garde anti-double-exécution).
const ALLOWED_FROM = {
    start: ['queued'],
    report: ['running'],
    analyze: ['report_received'],
    continueAuto: ['report_received', 'ai_analysis'],
    waitHuman: ['report_received', 'ai_analysis'],
    humanResponse: ['waiting_for_human'],
    resume: ['human_response_received'],
    resumed: ['resume_pending'],
    block: Object.values(STATES).filter(s => ![STATES.BLOCKED, STATES.COMPLETED].includes(s)),
    complete: Object.values(STATES).filter(s => s !== STATES.COMPLETED)
};

// Initialiser l'état s'il n'existe pas
function initState() {
    if (!fs.existsSync(STATE_DIR)) {
        fs.mkdirSync(STATE_DIR, { recursive: true });
    }
    // Lire le taskId du marqueur de rapport s'il existe
    let taskId = null;
    const REPORTS_DIR = path.join(AI_DIR, 'autopilot', 'reports');
    if (fs.existsSync(REPORTS_DIR)) {
        const markerFiles = fs.readdirSync(REPORTS_DIR).filter(f => f.endsWith('.json'));
        if (markerFiles.length > 0) {
            // Trier par date décroissante et prendre le plus récent
            markerFiles.sort((a, b) => {
                const timeA = fs.statSync(path.join(REPORTS_DIR, a)).mtimeMs;
                const timeB = fs.statSync(path.join(REPORTS_DIR, b)).mtimeMs;
                return timeB - timeA;
            });
            const latestMarker = path.join(REPORTS_DIR, markerFiles[0]);
            try {
                const markerContent = JSON.parse(fs.readFileSync(latestMarker, 'utf8').replace(/^\uFEFF/, ''));
                taskId = markerContent.taskId || markerContent.reportType;
                console.log(`✓ Read taskId "${taskId}" from marker: ${markerFiles[0]}`);
            } catch (err) {
                console.log(`⊗ Could not parse marker ${markerFiles[0]}: ${err.message}`);
            }
        }
    }

    if (!fs.existsSync(STATE_PATH)) {
        const initialState = {
            current: STATES.QUEUED,
            history: [],
            lastTransition: null,
            taskId: taskId,
            metadata: {}
        };
        fs.writeFileSync(STATE_PATH, JSON.stringify(initialState, null, 2));
        console.log(`Initialised state at ${STATE_PATH} with taskId: ${taskId || 'none'}`);
        return initialState;
    }

    const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    // S'assurer que taskId est préservé s'il vient d'un marqueur
    if (taskId && !state.taskId) {
        state.taskId = taskId;
        fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
        console.log(`✓ Preserved taskId "${taskId}" in state`);
    }
    return state;
}

// Appliquer une transition
function applyTransition(transitionName, taskId = null, metadata = {}) {
    const state = initState();
    const previous = state.current;

    // Déterminer la nouvelle état
    let newState;

    if (transitionName === 'start') {
        newState = STATES.RUNNING;
    } else if (transitionName === 'report') {
        newState = STATES.REPORT_RECEIVED;
    } else if (transitionName === 'analyze') {
        newState = STATES.AI_ANALYSIS;
    } else if (transitionName === 'continueAuto') {
        newState = STATES.AUTONOMOUS_CONTINUATION;
    } else if (transitionName === 'waitHuman') {
        newState = STATES.WAITING_FOR_HUMAN;
    } else if (transitionName === 'humanResponse') {
        newState = STATES.HUMAN_RESPONSE_RECEIVED;
    } else if (transitionName === 'resume') {
        newState = STATES.RESUME_PENDING;
    } else if (transitionName === 'resumed') {
        newState = STATES.RESUMED;
    } else if (transitionName === 'block') {
        newState = STATES.BLOCKED;
    } else if (transitionName === 'complete') {
        newState = STATES.COMPLETED;
    } else {
        console.error(`Unknown transition: ${transitionName}`);
        process.exit(1);
    }

    // Valider la transition : garde anti-double-exécution et anti-mauvais-état.
    if (previous === newState) {
        console.log(`State déjà ${newState} (${transitionName}) — no-op`);
        return state;
    }
    const allowed = ALLOWED_FROM[transitionName] || [];
    if (allowed.length && !allowed.includes(previous)) {
        console.error(`Transition refusée: ${transitionName} impossible depuis ${previous} (attendu: ${allowed.join(', ')})`);
        process.exit(2);
    }

    // Mettre à jour l'état
    if (taskId) state.taskId = taskId;
    state.current = newState;
    if (metadata) state.metadata = { ...state.metadata, ...metadata };
    state.history.push({
        from: previous,
        to: newState,
        transition: transitionName,
        timestamp: new Date().toISOString(),
        taskId: taskId || state.taskId
    });
    state.lastTransition = new Date().toISOString();

    // Persister
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
    console.log(`State transition: ${state.current} (${transitionName})`);

    // Publier les mises à jour aux fichiers de coordination
    publishStateUpdates(state);

    return state;
}

// Publier les mises à jour aux fichiers de coordination
function publishStateUpdates(state) {
    console.log('Publishing state updates...');

    // Mettre à jour PROJECT_STATE.md
    try {
        let psContent = fs.readFileSync(PROJECT_STATE_PATH, 'utf8');

        // Ajouter ou mettre à jour la section d'état actuel
        const stateSectionRegex = /^(## État de la machine à états).*$/m;
        const stateSectionContent = `## État de la machine à états\n**État actuel** : ${state.current}\n**Dernière transition** : ${state.lastTransition}\n**Tâche** : ${state.taskId || 'aucun'}\n`;

        if (stateSectionRegex.test(psContent)) {
            psContent = psContent.replace(stateSectionRegex, stateSectionContent);
        } else {
            // Ajouter après "## Verite courante"
            const lines = psContent.split('\n');
            const insertPos = lines.findIndex(line => line.trim() === '## Verite courante');
            if (insertPos >= 0) {
                lines.splice(insertPos + 1, 0, '', stateSectionContent);
                psContent = lines.join('\n');
            } else {
                psContent += '\n' + stateSectionContent;
            }
        }

        fs.writeFileSync(PROJECT_STATE_PATH, psContent);
        console.log('  ✓ PROJECT_STATE.md updated');
    } catch (err) {
        console.error(`  ✗ Failed to update PROJECT_STATE.md: ${err.message}`);
    }

    // Mettre à jour agents/locks.md selon l'état
    try {
        if (state.current === STATES.WAITING_FOR_HUMAN && state.taskId) {
            // Vérifier si un verrou existe déjà
            const lockId = `B-${state.taskId}-report`;
            const locksContent = fs.readFileSync(LOCKS_PATH, 'utf8');

            if (!locksContent.includes(lockId)) {
                const newLockLine = `| ${lockId} | Rapport OpenCode ${state.taskId} en attente décision humaine | waiting | Propriétaire |`;
                const headerEnd = locksContent.indexOf('#');
                const insertArea = headerEnd >= 0 ? locksContent.slice(0, headerEnd + 1) : locksContent;
                fs.writeFileSync(LOCKS_PATH, insertArea + newLockLine + '\n' + locksContent.slice(headerEnd + 1));
                console.log(`  ✓ agents/locks.md: lock ${lockId} added for WAITING_FOR_HUMAN`);
            }
        } else if (state.current === STATES.COMPLETED) {
            // Marquer le verrou comme done
            // (simplifié - en pratique on chercherait la bonne ligne)
            console.log('  ℹ COMPLETED state - locks would be released per workflow');
        }
    } catch (err) {
        console.error(`  ✗ Failed to update locks.md: ${err.message}`);
    }

    // Mettre à jour agents/tasks.md
    try {
        if (state.taskId) {
            const tasksContent = fs.readFileSync(TASKS_PATH, 'utf8');
            const taskExists = tasksContent.includes(`| ${state.taskId} |`);

            if (!taskExists) {
                // Trouver la fin du tableau des verrous
                const lastTableEnd = tasksContent.lastIndexOf('|');
                const newTaskRow = `\n| ${state.taskId} | rapport OpenCode | Factory V3 | main | ${state.current} | ${new Date().toISOString()} | en cours |`;
                fs.writeFileSync(TASKS_PATH, tasksContent.slice(0, lastTableEnd) + newTaskRow + tasksContent.slice(lastTableEnd));
                console.log(`  ✓ agents/tasks.md: task ${state.taskId} added with state ${state.current}`);
            }
        }
    } catch (err) {
        console.error(`  ✗ Failed to update tasks.md: ${err.message}`);
    }
}

// Gérer les transitions depuis la ligne de commande
const args = process.argv.slice(2);

if (args.length === 0) {
    console.error('Usage: node scripts/state-machine.mjs <transition|status> [--task <taskId>]');
    console.log('Available transitions: start, report, analyze, continueAuto, waitHuman, humanResponse, resume, resumed, block, complete');
    process.exit(1);
}

const transition = args[0];
const taskFlagIndex = args.indexOf('--task');
const taskId = taskFlagIndex >= 0 ? args[taskFlagIndex + 1] : null;

if (transition === 'status') {
    const state = initState();
    console.log(JSON.stringify(state, null, 2));
    process.exit(0);
}

try {
    const state = applyTransition(transition, taskId);
    console.log(`\nCurrent state: ${state.current}`);
    console.log(`Task: ${state.taskId || 'aucun'}`);
    console.log(`History entries: ${state.history.length}`);
    process.exit(0);
} catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
}