# Carte de profil : installation et sécurité

Chaque jour, GitHub Actions relit les chiffres, redessine la carte en anglais (`assets/profile-night.svg`, `assets/profile-day.svg`) et en français (`assets/profile-night-fr.svg`, `assets/profile-day-fr.svg`), puis les enregistre sur la branche `output`, avec `data/stats.json`. Si seule la date a changé, rien n'est enregistré : pas de commit vide.

Le robot ne commite jamais sur `master` : cette branche ne contient que le code, et son propriétaire reste le seul contributeur. Les README affichent les images directement depuis `output` (adresse `raw.githubusercontent.com`) : GitHub les garde en cache quelques minutes après chaque mise à jour.

## Installation (une seule fois)

L'accès à vos dépôts passe par une application GitHub privée. Il n'y a aucun jeton à renouveler : à chaque lancement, le workflow obtient un jeton valable une heure, en lecture seule, qu'il révoque à la fin.

1. **Créer l'application.** GitHub › Settings › Developer settings › GitHub Apps › New GitHub App.
   - GitHub App name : un nom libre, unique sur GitHub (par exemple `mickaellherminez-profile-card`).
   - Homepage URL : l'adresse de ce dépôt.
   - Webhook : décocher **Active**.
   - Repository permissions : **Metadata**, **Issues**, **Pull requests**, toutes en **Read-only**. Rien d'autre, surtout pas *Contents*.
   - Account permissions : aucune.
   - Where can this GitHub App be installed : **Only on this account**.
   - Create GitHub App, puis noter l'**App ID** affiché en haut de la page.
2. **Créer la clé.** Sur la même page : Private keys › **Generate a private key**. Un fichier `.pem` est téléchargé.
3. **Installer l'application.** Menu de gauche › Install App › votre compte › **All repositories** › Install.
4. **Créer l'environnement.** Dans ce dépôt : Settings › Environments › New environment › `stats`.
   - Deployment branches and tags : **Selected branches and tags** › ajouter `master`.
   - Environment secrets › Add secret : `APP_ID` = l'App ID.
   - Environment secrets › Add secret : `APP_PRIVATE_KEY` = tout le contenu du fichier `.pem`, lignes `-----BEGIN…` et `-----END…` comprises.
   - Supprimer ensuite le fichier `.pem` de votre ordinateur.
5. **Premier lancement.** Actions › Profile card › Run workflow.
   Si le message « Figures dropped » apparaît, vérifier que l'application est installée sur tous les dépôts. Si les chiffres sont justes, relancer en cochant `rebaseline`.

## Comment l'accès est isolé

- **Jetons courts et limités.** Le jeton fabriqué à chaque lancement dure une heure, ne peut que lire (Metadata, Issues, Pull requests) et est révoqué en fin de job. Il n'a jamais accès au code.
- **Deux jobs.** Aucune étape ne peut à la fois lire des données privées et modifier le dépôt :

| Job | Voit la clé et le jeton | Peut écrire dans le dépôt | Rôle |
| --- | --- | --- | --- |
| `collect` | Oui | Non (lecture seule) | Lance les tests, puis relève les totaux |
| `publish` | Non | Oui (commite sur `output`) | Vérifie les totaux, redessine la carte, enregistre |

- **Contrôle des totaux.** Seuls les totaux passent d'un job à l'autre. `scripts/store-stats.mjs` refuse tout ce qui n'est pas exactement la liste attendue d'entiers positifs et de noms de langages : un nom de dépôt ou un titre ne peut pas être publié, même par erreur.

La clé privée de l'application n'expire pas : c'est ce qui rend le renouvellement inutile. Elle est protégée par l'environnement `stats` (limité à `master`) et par la séparation des jobs. Pour la changer : Private keys › Generate a private key, remplacer le secret `APP_PRIVATE_KEY`, puis supprimer l'ancienne clé dans la liste.

## Ce qui est public, ce qui ne l'est pas

| Public | Jamais publié |
| --- | --- |
| Les scripts, le workflow et ses journaux | La clé privée et les jetons |
| Des totaux : nombre de dépôts, de PR, d'issues, taille du code | Les noms des dépôts privés |
| L'historique de ces totaux, à chaque changement | Le code, les titres de PR et d'issues |
| La liste des langages, dépôts privés compris | |

L'historique permet de voir quels jours les totaux ont bougé, activité privée comprise.

## Bonnes pratiques

- Activer la double authentification sur le compte GitHub.
- Relire toute pull request qui touche `scripts/`, `test/` ou `.github/` avant de la fusionner : le code présent sur `master` s'exécute à côté de la clé.
- Ne pas ajouter d'action tierce au workflow.
- Au moindre doute : Settings › Applications › Installed GitHub Apps › Suspend (ou supprimer la clé). La carte reste affichée avec les derniers chiffres.
- Protéger `master` ne gêne pas le workflow, qui ne pousse que sur `output`. Ne protégez pas `output`, sinon le `git push` du job `publish` sera refusé.

## Tests

```bash
node --test
```

Ils tournent aussi dans le workflow, avant la collecte : s'ils échouent, rien n'est publié.

## Regénérer la carte sur son Mac

La carte et ses chiffres sont sur la branche `output`. Une seule fois, la récupérer dans le dossier `card/` (ignoré par `master`) :

```bash
git fetch origin output
git worktree add card output
```

Ensuite, `git -C card pull` récupère les derniers chiffres et `node scripts/render.mjs` redessine les SVG dans `card/assets/`. Inutile de les commiter : le workflow le fait chaque jour.

## Lignes de code (estimation)

Compter les lignes demanderait de lire le code de tous les dépôts. La carte utilise donc les statistiques de langages de GitHub (Linguist), accessibles avec la seule permission *Metadata*, et mises à jour chaque jour :

- la taille du code, en octets, de tous les dépôts qui ne sont pas des forks ;
- les fichiers tiers, générés et de documentation sont déjà exclus par GitHub ;
- tous les auteurs sont comptés, pas seulement vous.

Le nombre de lignes affiché est une **estimation** : la taille divisée par `bytesPerLine` (dans `data/config.json`), arrondie au millier et précédée de `~`. La valeur 45 vient d'une mesure faite en décembre 2026 sur ces mêmes dépôts : 37,0 Mo pour environ 817 000 lignes comptées par `cloc`.

## Années d'expérience

`careerStartDate` dans `data/config.json` (format `AAAA-MM-JJ`) donne le nombre exact de jours et d'années, recalculé à chaque rendu. Sans cette date, la carte compte depuis le 1er janvier de `careerStartYear` et affiche un nombre de jours approximatif (`~`).

## Paquets npm

La liste est dans `npmPackages`, dans `data/config.json`. Les noms à portée (`@scope/nom`) sont acceptés.
