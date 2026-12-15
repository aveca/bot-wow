#!/usr/bin/env node
/**
 * detect-new-report.mjs
 *
 * Mechanisme de détection des rapports OpenCode publiés.
 *
 * Détecte les marqueurs de rapport dans .ai/autopilot/reports/,
 * met à jour PROJECT_STATE.md et agents/tasks.md,
 * et émet un signal de reprise.
 *
 * Usage: node scripts/detect-new-report.mjs
 *
 * Précédemment inexistant — créé pour corriger l'incident P0
 * "Rupture de la boucle autonome Factory × OpenCode × ChatGPT".
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AI_DIR = path.join(ROOT, '.ai');
const REPORTS_DIR = path.join(AI_DIR, 'autopilot', 'reports');
const RUNS_DIR = path.join(AI_DIR, 'autopilot', 'runs');
const STATE_PATH = path.join(ROOT, 'PROJECT_STATE.md');
const TASKS_PATH = path.join(ROOT, 'agents', 'tasks.md');
const LOCKS_PATH = path.join(ROOT, 'agents', 'locks.md');

const NOW = Date.now();

console.log('=== detect-new-report.mjs ===');
console.log('Starting report detection...');

// 1. Lister tous les marqueurs de rapport
const reportFiles = fs.readdirSync(REPORTS_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => path.join(REPORTS_DIR, f));

console.log(`Found ${reportFiles.length} report marker(s)`);

// 2. Analyser chaque marqueur
for (const reportFile of reportFiles) {
    console.log(`\nProcessing: ${path.basename(reportFile)}`);

    let markerContent;
    try {
        markerContent = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
    } catch (err) {
        console.error(`  ERROR: Failed to parse JSON: ${err.message}`);
        continue;
    }

    const { taskId, reportType, sha, verdict, timestamp, humanRequired } = markerContent;

    if (!taskId) {
        console.error(`  ERROR: Missing taskId in ${reportFile}`);
        continue;
    }

    console.log(`  taskId: ${taskId}`);
    console.log(`  reportType: ${reportType}`);
    console.log(`  sha: ${sha}`);
    console.log(`  verdict: ${verdict}`);
    console.log(`  humanRequired: ${humanRequired}`);

    // 3. Vérifier si le rapport a déjà été traité (déjà dans PROJECT_STATE.md "Prochaine action")
    const existingState = fs.readFileSync(STATE_PATH, 'utf8');
    const alreadyProcessed = existingState.includes(`taskId: ${taskId}`);

    if (alreadyProcessed) {
        console.log(`  ALREADY PROCESSED: task ${taskId} already appears in PROJECT_STATE.md`);
        continue;
    }

    // 4. Mettre à jour PROJECT_STATE.md - section "Prochaine action"
    const stateUpdate = `
## Prochaine action (rapport OpenCode ${taskId})

**Rapport publié** : ${reportType}
**SHA** : ${sha}
**Verdict** : ${verdict}
**Date** : ${new Date(timestamp).toISOString()}
**Besoin décision humaine** : ${humanRequired ? 'OUI' : 'NON'}

*Détecté par detect-new-report.mjs le ${new Date().toISOString()}*

`.trim();

    // Insérer après "## Prochaine action" existant ou en créer une nouvelle
    let newStateContent;
    const stateMarkerRegex = /^(## Prochaine action \(rapport OpenCode .+\))$/m;
    const stateMarkerMatch = existingState.match(stateMarkerRegex);

    if (stateMarkerMatch) {
        // Remplacer le marqueur existant
        newStateContent = existingState.replace(
            stateMarkerRegex,
            stateUpdate
        );
    } else {
        // Ajouter à la fin du fichier, avant la section "Verite courante" si présente
        const lines = existingState.split('\n');
        const insertPos = lines.findIndex(line => line.trim() === '## Verite courante');
        const insertionPoint = insertPos >= 0 ? insertPos : lines.length;

        newStateContent = [...lines.slice(0, insertionPoint), '', stateUpdate, ...lines.slice(insertionPoint)].join('\n');
    }

    fs.writeFileSync(STATE_PATH, newStateContent + '\n');
    console.log(`  ✓ PROJECT_STATE.md updated`);

    // 5. Mettre à jour agents/tasks.md - créer une nouvelle tâche si nécessaire
    let tasksContent = '';
    if (fs.existsSync(TASKS_PATH)) {
        tasksContent = fs.readFileSync(TASKS_PATH, 'utf8');
    }

    const newTaskLine = `| ${taskId} | rapport OpenCode | Factory V3 | ${humanRequired ? 'main' : 'current'} | waiting | ${new Date(timestamp).toISOString()} | awaiting human review of ${humanRequired ? 'Stripe settings & fiscal profile' : 'autonomous continuation'} |`;

    // Vérifier si la tâche existe déjà
    const taskExists = tasksContent.includes(`| ${taskId} |`);

    if (!taskExists) {
        // Ajouter la nouvelle tâche à la fin du tableau
        const taskSectionEnd = tasksContent.indexOf('##');
        const insertArea = taskSectionEnd >= 0 ? tasksContent.slice(0, taskSectionEnd) : tasksContent;

        const newTaskRow = `\n| ${taskId} | rapport OpenCode | Factory V3 | main | waiting | ${new Date(timestamp).toISOString()} | awaiting human review |`;

        fs.writeFileSync(TASKS_PATH, insertArea + newTaskRow + '\n' + (tasksContent.slice(taskSectionEnd) || ''));
        console.log(`  ✓ agents/tasks.md updated - task ${taskId} added`);
    } else {
        console.log(`  ✓ agents/tasks.md: task ${taskId} already exists`);
    }

    // 6. Mettre à jour agents/locks.md si décision humaine nécessaire
    if (humanRequired) {
        const locksContent = fs.readFileSync(LOCKS_PATH, 'utf8');
        const newLockLine = `| B-${taskId}-report | Rapport OpenCode ${taskId} nécessite décision propriétaire | pending | Propriétaire |`;

        // Vérifier si le verrou existe déjà
        const lockExists = locksContent.includes(`B-${taskId}-report`);

        if (!lockExists) {
            // Trouver l'en-tête du tableau des verrous : | id | scope | agent | branch | status | expires | result |
            const headerRow = locksContent.indexOf('| id |');
            if (headerRow >= 0) {
                // Insérer après l'en-tête (avant la première ligne de données)
                const afterHeader = locksContent.indexOf('\n', headerRow);
                const insertArea = afterHeader >= 0 ? locksContent.slice(0, afterHeader + 1) : locksContent;

                fs.writeFileSync(LOCKS_PATH, insertArea + newLockLine + '\n' + locksContent.slice(afterHeader + 1));
                console.log(`  ✓ agents/locks.md updated - lock B-${taskId}-report added`);
            } else {
                // Fallback : ajouter à la fin
                fs.appendFileSync(LOCKS_PATH, '\n' + newLockLine);
                console.log(`  ✓ agents/locks.md updated - lock B-${taskId}-report added (fallback)`);
            }
        } else {
            console.log(`  ✓ agents/locks.md: lock B-${taskId}-report already exists`);
        }
    }

    // 7. Signaliser la reprise (créer un événement dans runs/)
    const RUNS_DIR = path.join(AI_DIR, 'autopilot', 'runs');
    if (!fs.existsSync(RUNS_DIR)) {
        fs.mkdirSync(RUNS_DIR, { recursive: true });
    }
    const signalPath = path.join(RUNS_DIR, `signal-${taskId}.json`);
    const signal = {
        type: 'report_detected',
        taskId,
        reportType,
        sha,
        verdict,
        timestamp: new Date().toISOString(),
        handled: false
    };
    fs.writeFileSync(signalPath, JSON.stringify(signal, null, 2));
    console.log(`  ✓ Signal emitted: ${signalPath}`);
}

// 8. Résumé
const remainingFiles = fs.readdirSync(REPORTS_DIR).filter(f => f.endsWith('.json'));
console.log(`\n=== Detection complete ===`);
console.log(`Reports scanned: ${reportFiles.length}`);
console.log(`Signals emitted: ${fs.readdirSync(RUNS_DIR).filter(f => f.startsWith('signal-')).length}`);
console.log('==============================\n');

process.exit(0);