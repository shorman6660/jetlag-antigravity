# Règles de synchronisation du projet — JetLag Antigravity

## 1. GitHub (code source et fichiers utiles)
- **Dépôt distant (`origin`)** : `https://github.com/shorman6660/jetlag-antigravity.git` (branche `main`).
- Seuls les fichiers utiles du projet doivent être versionnés et poussés sur GitHub.
- Ne jamais forcer l'ajout (`git add -f`) de fichiers ignorés par `.gitignore` (notamment `*.apk`, `*.zip`, fichiers temporaires, logs, caches, `.env`, fichiers système).
- Lorsque l'utilisateur demande de synchroniser le projet ou de terminer sa session :
  1. Vérifier les fichiers modifiés avec `git status`.
  2. Vérifier la présence éventuelle de fichiers `.apk` ou `.zip` à sauvegarder sur Google Drive (voir section 2).
  3. Commiter les modifications utiles avec un message clair et pousser vers `origin main`.

## 2. Google Drive (archives `.apk` et `.zip`)
- **Dossier cible** : `a-github-fichiers`
- **ID Google Drive** : `1kOwKDvPRrH4VTttZ5t-bkHkuP8pLJ58N`
- **Lien** : https://drive.google.com/drive/folders/1kOwKDvPRrH4VTttZ5t-bkHkuP8pLJ58N
- Tous les fichiers `.apk` et `.zip` générés pour le projet doivent être copiés dans ce dossier Google Drive via le CLI `gdrive` (et jamais poussés sur GitHub) :
  - Lister d'abord le dossier (`gdrive readonly ls 1kOwKDvPRrH4VTttZ5t-bkHkuP8pLJ58N`).
  - Si un fichier portant le même nom existe déjà, le mettre à jour en place (`gdrive mutate update <FILE_ID> <chemin_local>`), sinon le téléverser (`gdrive mutate upload <chemin_local> --parent 1kOwKDvPRrH4VTttZ5t-bkHkuP8pLJ58N`).
