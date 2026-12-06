# Runbook — élévation UAC unique : `SargaFactory-Supervisor` (2026-12-06)

Mission `BOTWOW-P0-POSTMERGE-VERIFICATION-20261205`, section 5.
**Action humaine requise. Aucune tentative de contournement n'a été faite.**

## 1. Le défaut (prouvé, pas supposé)

La tâche planifiée Windows `SargaFactory-Supervisor` est à l'état `Ready` et lance à
chaque ouverture de session :

| propriété | valeur réelle (lue le 2026-12-06) |
|---|---|
| `State` | `Ready` |
| Principal | `user` / `Limited` / `Interactive` |
| Action | `C:\Program Files\nodejs\node.exe` |
| Arguments | `"C:\Users\user\Documents\GitHub\sargagame\scripts\local-factory\supervisor.cjs" --watch` |
| WorkingDirectory | `C:\Users\user\Documents\GitHub\sargagame` |
| Déclencheur | `LogonTrigger`, `Enabled=True`, `StartWhenAvailable=true` |
| `LastRunTime` | 2026-12-05 18:08:29 |
| `LastResult` | **1** |
| `NextRunTime` | (vide) |

**Preuve de la cause racine** : le script cible `supervisor.cjs` **n'existe pas**.

```
C:\Users\user\Documents\GitHub\sargagame\scripts\local-factory\
  .gitignore   config.json   factory-runner.cjs (34 245 o)   factory.cjs (15 158 o)
  handlers.cjs (3 285 o)     install-tasks.ps1              LAST_RUN.md
  README.md                   uninstall-tasks.ps1
```

Le dossier existe, `node.exe` existe (v24.14.0), le workdir existe — seul `supervisor.cjs`
manque. D'où `LastResult = 1` : `node.exe` s'ouvre, échoue immédiatement sur le module
introuvable, et la fenêtre console reste visible jusqu'à la fermeture manuelle.
C'est exactement le symptôme observé (« fenêtre CMD/PowerShell au logon »).

## 2. Pourquoi l'agent est bloqué

Fichier de définition : `C:\Windows\System32\Tasks\SargaFactory-Supervisor`

| identité | droits |
|---|---|
| `Owner` | `BUILTIN\Administrateurs` |
| `DESKTOP-HG0O76B\user` | **Read, Synchronize** (Allow) — lecture seule |
| `BUILTIN\Administrateurs` | Write, Delete, Read, ChangePermissions, TakeOwnership, Synchronize |
| `AUTORITE NT\Système` | Write, Delete, Read, ChangePermissions, TakeOwnership, Synchronize |

Les trois voies sans élévation ont été **réellement tentées et refusées** le 2026-12-04 :

1. `Register-ScheduledTask -Force` — refusé (fichier possédé par `BUILTIN\Administrateurs`)
2. `Disable-ScheduledTask` — refusé
3. `schtasks /Change /DISABLE` — refusé

## 3. Le XML préparé (vérifié, réparé)

Fichier : `C:\Users\user\AppData\Local\Temp\opencode\tasks-backup\SargaFactory-Supervisor-disabled.xml`

- 3 252 octets, **UTF-16LE avec BOM** (`FF FE`), chargé et validé par `XmlDocument.Load` → XML bien formé.
- **Contenu identique à la tâche réelle sur tous les points fonctionnels** — principal
  (`S-1-5-21-…-1001`, `LogonType InteractiveToken`), déclencheur (`LogonTrigger`, `Delay PT1M`),
  action (`node.exe` + argument + workdir inchangés), `ExecutionTimeLimit PT0S`,
  `MultipleInstancesPolicy IgnoreNew`, `StartWhenAvailable true`.
- **Seule différence** : `<Enabled>true</Enabled>` → **`<Enabled>false</Enabled>`**.

Contenu exact de la balise `<Settings>` (le seul point qui change) :

```xml
<Settings>
  <Enabled>false</Enabled>
  <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
  <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
  <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
  <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
  <StartWhenAvailable>true</StartWhenAvailable>
  ...
</Settings>
```

Réparation du 2026-12-06 : la `<Description>` d'origine était en double-encodage
(codepoints `00C3 00A9` au lieu de `00E9`). Le fichier a été régénéré proprement ;
**l'ancien fichier est conservé** à côté :
`SargaFactory-Supervisor-disabled.xml.backup-mojibake-20261206`.

## 4. Commande d'élévation (à exécuter dans un PowerShell administrateur)

```powershell
$xml = "C:\Users\user\AppData\Local\Temp\opencode\tasks-backup\SargaFactory-Supervisor-disabled.xml"
$def = [System.IO.File]::ReadAllText($xml, [System.Text.Encoding]::Unicode)
Register-ScheduledTask -Xml $def -TaskName "SargaFactory-Supervisor" -TaskPath "\" -Force
```

**Ne pas utiliser** `Get-Content -Raw` seul : le fichier est en UTF-16 sans que PowerShell
le devine de façon fiable en 5.1, ce qui corromprait les accents de la description.
`ReadAllText(..., Unicode)` force le décodage correct (vérifié : `<Description>` se lit
`vérifie` / `redémarre`).

### Contrôle immédiat après exécution (à coller dans la même fenêtre)

```powershell
Get-ScheduledTask -TaskName "SargaFactory-Supervisor" | Select-Object TaskName, State
```

Attendu : `State = Disabled`.

### Rollback (si un comportement inattendu apparaît)

Le XML d'origine désactivant uniquement cette tâche est réversible en réenregistrant la
définition active depuis une sauvegarde. La définition active initiale est conservée telle
quelle dans le registre des tâches jusqu'à l'écrasement : si vous voulez un filet complet
avant l'opération, exportez-la d'abord (lecture seule, aucune modification) :

```powershell
Export-ScheduledTask -TaskName "SargaFactory-Supervisor" `
  | Out-File "C:\Users\user\AppData\Local\Temp\opencode\tasks-backup\SargaFactory-Supervisor-active-before-20261206.xml" -Encoding unicode
```

## 5. Périmètre strict de cette action

- **Modifier uniquement** la tâche `SargaFactory-Supervisor`.
- Ne toucher à **aucune autre** tâche planifiée (`SargagameAutopilot`, `OmniRoute-Autostart`,
  `FactoryV3-Watchdog` et toutes les autres restent en l'état).
- **Ne redémarrer aucun service vivant** : superviseur `f3.py supervise` (pid 21776) et
  routeur OmniRoute 8787 (pid 34636) sont opérationnels et ne doivent pas être touchés.

## 6. Après l'élévation

Rouvrir une session pour confirmer qu'aucune fenêtre console n'apparaît plus au logon,
puis faire suivre le résultat pour mise à jour de `PROJECT_STATE.md`.