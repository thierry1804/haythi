# Sauvegarde et restauration

Une sauvegarde par jour (timer systemd, 02:30 UTC, jusqu'à 15 min de décalage ; rattrapée au démarrage si le serveur était éteint).

| Élément | Emplacement |
|---------|-------------|
| Archives | `/var/backups/haythi/haythi-AAAAMMJJTHHMMSSZ.tar.gz[.enc]` et leur `.sha256` |
| Droits | dossier `700`, fichiers `600`, propriétaire `www-data` ; masqué au service API |
| Hors de portée de | `/var/www`, et `/opt/haythi-api` (donc du `rsync --delete` du déploiement) |
| Code | `server/scripts/backup.js`, `server/src/backup.js` |
| Unités | `haythi-backup.service`, `haythi-backup.timer`, `haythi-backup-trigger.service`, `haythi-backup-trigger.path` (installées par `scripts/deploy-vps.sh` via `server/deploy/install-backup.sh`) |
| État | `/opt/haythi-api/data/backup-status.json` (écrit par `backup.js` après chaque exécution : noms, tailles, dates, dernier résultat) |

## Suivi et déclenchement depuis le back-office

Page « Journal et sauvegardes » > onglet « Sauvegardes » : dernière archive, nombre, chiffrement, dernier résultat, alerte si la dernière archive a plus de 36 h. Lecture seule : aucune archive n'est téléchargeable depuis le web.

- **Le service de l'API ne voit pas `/var/backups/haythi`** (`InaccessiblePaths` dans `haythi-contact.service`, volontairement conservé). Elle lit uniquement `data/backup-status.json`, que `backup.js` écrit (`BACKUP_STATUS_FILE` pour changer l'emplacement) et qui ne contient ni contenu ni chemin. Tant qu'aucune sauvegarde n'a tourné depuis le déploiement, l'onglet affiche « non disponible ».
- **« Lancer une sauvegarde »** : l'API dépose `data/backup-trigger` (une demande par 10 minutes). `haythi-backup-trigger.path` (root) détecte le fichier et démarre `haythi-backup-trigger.service`, qui le supprime puis exécute `backup.js run` sous `www-data` avec le même durcissement que `haythi-backup.service`. Pas de `sudo`, aucune commande lancée depuis Node. Plafond côté systemd : 3 démarrages par 10 minutes (`StartLimitBurst`) ; au-delà l'unité `.path` passe en échec, `sudo systemctl reset-failed haythi-backup-trigger.path haythi-backup-trigger.service && sudo systemctl restart haythi-backup-trigger.path`.
- Une demande qui reste en attente plus de 3 minutes est signalée dans l'interface : vérifier `systemctl status haythi-backup-trigger.path`.
- Vérifier l'installation : `systemctl is-active haythi-backup-trigger.path` (« active »), puis lancer une sauvegarde depuis l'interface et lire `journalctl -u haythi-backup -n 20`.

Le journal d'activité (même page, onglet « Journal ») est dans la base (table `audit_log`, 180 jours) : il est donc inclus dans les archives.

## Contenu et données personnelles

| Donnée | Dans l'archive |
|--------|----------------|
| Base SQLite (leads, suivi, contenu, compte admin, statistiques agrégées) | Oui, copie par l'API de sauvegarde en ligne de SQLite |
| Images `data/media/` | Oui |
| `data/quota.json` | Compteurs d'envoi seulement (`byIp` et `byEmail` vidés) |
| Journal des visites `visit_hits` (IP, navigateur) | **Non** : la page de confidentialité annonce 30 jours, une copie sauvegardée prolongerait cette durée |
| Sessions admin | Non : il faut se reconnecter après restauration |
| `.env` (secrets) | Non : le conserver à part, dans un gestionnaire de mots de passe |

Conservation : 14 jours par défaut (`BACKUP_RETENTION_DAYS`, de 1 à 30). Si les sauvegardes échouent durablement, la plus récente est gardée au-delà de la rétention configurée, jamais plus de 30 jours. La purge n'a lieu que lorsque la sauvegarde s'exécute ; elle ne touche ni les copies hors site ni les dossiers restaurés, à supprimer soi-même.

Un lead supprimé ou anonymisé reste présent dans les archives antérieures jusqu'à leur expiration. Après une restauration, refaire les suppressions et anonymisations demandées depuis la date de l'archive.

L'archive contient le hash du mot de passe admin, le secret TOTP et les leads : activer le chiffrement.

## Chiffrement (recommandé)

Chaque archive est chiffrée en AES-256-GCM avec une clé aléatoire, elle-même chiffrée par une clé publique RSA. Le serveur n'a que la clé publique : il ne peut pas relire ses archives. **Clé privée ou phrase secrète perdue = archives inutilisables.**

Sur le poste de dev (PowerShell), depuis `server/`, avec un dossier de clés hors du dépôt :

```powershell
$env:BACKUP_KEY_PASSPHRASE = 'phrase secrète longue'
node scripts/backup.js keygen C:\chemin\hors\depot\cles-haythi
Remove-Item Env:BACKUP_KEY_PASSPHRASE
scp C:\chemin\hors\depot\cles-haythi\backup-public.pem ubuntu@<ip-vps>:/tmp/
```

Ranger `backup-private.pem` et la phrase secrète en deux endroits sûrs, hors du VPS. Puis sur le VPS :

```bash
sudo install -o root -g root -m 644 /tmp/backup-public.pem /etc/haythi-backup-public.pem
echo 'BACKUP_PUBLIC_KEY_FILE=/etc/haythi-backup-public.pem' | sudo tee -a /opt/haythi-api/.env
sudo systemctl start haythi-backup
sudo journalctl -u haythi-backup -n 5 --no-pager   # doit indiquer « chiffrée »
```

Les archives en clair créées auparavant restent jusqu'à expiration ; les supprimer si besoin. Si la clé configurée est illisible ou invalide, la sauvegarde échoue : elle ne repasse jamais en clair.

## Contrôle d'intégrité et surveillance

À chaque exécution : `integrity_check` et `foreign_key_check` sur la copie de la base, puis extraction de l'archive produite et comparaison de chaque fichier à son empreinte (avant chiffrement). Le fichier `.sha256` permet de contrôler une copie : `cd /var/backups/haythi && sudo sh -c 'sha256sum -c *.sha256'`.

```bash
systemctl list-timers haythi-backup.timer --no-pager   # prochaine exécution
systemctl --failed                                     # un échec laisse l'unité en « failed »
sudo journalctl -u haythi-backup -n 30 --no-pager
sudo journalctl -u haythi-backup -p warning --since '-7 days' --no-pager
sudo ls -l /var/backups/haythi                         # vérifier la date de la dernière archive
```

Code de sortie `1` : aucune archive produite. Code `2` : archive produite mais incomplète ou suspecte (image dont le contenu ne correspond plus à son nom, `quota.json` illisible). Aucune alerte n'est envoyée : consulter ces commandes régulièrement.

Lancer à la demande : `sudo systemctl start haythi-backup`.

Espace disque : chaque archive contient toutes les images (jusqu'à 500 fichiers de 4 Mo), multipliées par le nombre de jours conservés, plus environ trois fois la taille d'une archive pendant l'exécution. Surveiller `df -h /var`.

## Copie hors site

**Les archives sont sur le même disque que les données : elles protègent d'une erreur ou d'une corruption, pas de la perte, du vol ou de la compromission du VPS.** Rapatrier régulièrement la dernière archive (idéalement chaque semaine) sur une autre machine.

Depuis le poste de dev (PowerShell) :

```powershell
ssh -t ubuntu@<ip-vps> 'sudo rm -rf /tmp/haythi-pull && sudo install -d -o ubuntu -m 700 /tmp/haythi-pull && f=$(sudo sh -c ''ls -1 /var/backups/haythi/haythi-*.tar.gz* | grep -v sha256 | tail -n 1'') && sudo install -o ubuntu -m 600 $f $f.sha256 /tmp/haythi-pull/'
scp "ubuntu@<ip-vps>:/tmp/haythi-pull/*" D:\sauvegardes-haythi\
ssh ubuntu@<ip-vps> 'rm -rf /tmp/haythi-pull'
node scripts/backup.js verify D:\sauvegardes-haythi\haythi-....tar.gz.enc --key C:\chemin\hors\depot\cles-haythi\backup-private.pem
```

(`verify` d'une archive chiffrée demande `$env:BACKUP_KEY_PASSPHRASE`.) Appliquer aux copies la même durée de conservation (30 jours au plus) et un disque chiffré si elles ne le sont pas.

## Restauration

`restore` déchiffre, extrait et vérifie dans un dossier **neuf** ; il n'écrase jamais des données existantes. Dossier obtenu : `haythi.sqlite`, `media/`, `quota.json`, `manifest.json`.

### Archive chiffrée : préparer sur le poste de dev

La clé privée ne va pas sur le VPS. Rapatrier l'archive (ci-dessus, ou reprendre une copie hors site), puis depuis `server/` :

```powershell
$env:BACKUP_KEY_PASSPHRASE = 'phrase secrète'
node scripts/backup.js restore D:\sauvegardes-haythi\haythi-....tar.gz.enc D:\sauvegardes-haythi\restore --key C:\chemin\hors\depot\cles-haythi\backup-private.pem
Remove-Item Env:BACKUP_KEY_PASSPHRASE
ssh ubuntu@<ip-vps> 'rm -rf /tmp/haythi-restore && mkdir -m 700 /tmp/haythi-restore'
scp -r D:\sauvegardes-haythi\restore ubuntu@<ip-vps>:/tmp/haythi-restore/data
Remove-Item -Recurse -Force D:\sauvegardes-haythi\restore
```

Sur le VPS, la source est alors `/tmp/haythi-restore/data`.

### Archive en clair : préparer sur le VPS

```bash
sudo ls -1 /var/backups/haythi
sudo install -d -o www-data -g www-data -m 700 /tmp/haythi-restore
cd /opt/haythi-api
sudo -u www-data node scripts/backup.js restore /var/backups/haythi/haythi-....tar.gz /tmp/haythi-restore/data
```

### Mise en place (VPS)

```bash
SRC=/tmp/haythi-restore/data
OLD=/opt/haythi-api/data.avant-restauration
sudo test -f "$SRC/haythi.sqlite"
sudo systemctl stop haythi-contact haythi-backup.timer
sudo mv /opt/haythi-api/data "$OLD"
sudo mv "$SRC" /opt/haythi-api/data
sudo chown -R www-data:www-data /opt/haythi-api/data
sudo chmod 750 /opt/haythi-api/data
sudo systemctl start haythi-contact haythi-backup.timer
curl -fsS http://127.0.0.1:8787/healthz; echo
sudo journalctl -u haythi-contact -n 20 --no-pager
```

Vérifier la connexion admin, la liste des leads et les images du site. Puis supprimer l'ancien dossier (données personnelles ; le prochain déploiement le supprimerait aussi, car seul `data` est exclu du `rsync --delete`) :

```bash
sudo rm -rf /opt/haythi-api/data.avant-restauration /tmp/haythi-restore
```

En cas de problème avant cette suppression : arrêter le service, remettre `data.avant-restauration` à la place de `data`, redémarrer.

Si `DATABASE_PATH` n'est pas `data/haythi.sqlite`, renommer la base restaurée en conséquence. Sur un VPS neuf : déployer d'abord, recréer `.env`, puis restaurer.

## Test de restauration

Les tests (`npm test` dans `server/`) couvrent sauvegarde, chiffrement, restauration, altération et purge. Les compléter chaque trimestre par un essai réel : rapatrier la dernière archive et lancer `verify` avec la clé privée.
