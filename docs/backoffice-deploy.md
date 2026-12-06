# Back-office HAYTHI — déploiement

Checklist ordonnée. Spec : `docs/superpowers/specs/2026-11-08-backoffice-design.md`.

```
https://haythi.mg          -> /var/www/html (statique)
  POST /api/contact        -> 127.0.0.1:8787
  POST /api/t              -> 127.0.0.1:8787   (beacon, après privacy)
https://admin.haythi.mg    -> Cloudflare Access -> Apache
  /api/*                   -> 127.0.0.1:8787   (cookies same-site)
  /*                       -> 127.0.0.1:8090   (conteneur Docker UI)
```

## Où se trouvent les fichiers (dépôt vs VPS)

Les commandes ci-dessous s'exécutent **sur le VPS**, où le dépôt n'est pas cloné. Le contenu de `server/` du dépôt est synchronisé dans `/opt/haythi-api` (script `server/deploy/remote-setup.sh`, ou rsync manuel), donc les snippets sont sur le VPS dans `/opt/haythi-api/deploy/`.

| Dépôt (poste de dev) | VPS |
|----------------------|-----|
| `server/deploy/apache-admin.conf.snippet` | `/opt/haythi-api/deploy/apache-admin.conf.snippet` |
| `server/deploy/apache-api-t.conf.snippet` | `/opt/haythi-api/deploy/apache-api-t.conf.snippet` |
| `server/deploy/nginx-api.conf.snippet` | `/opt/haythi-api/deploy/nginx-api.conf.snippet` |
| `server/scripts/create-admin.js` | `/opt/haythi-api/scripts/create-admin.js` |
| `admin/` (UI Docker) | `/opt/haythi-admin/` (copié depuis le poste, voir étape 4) |

Avant l'étape 2, vérifier que les snippets sont bien là : `ls /opt/haythi-api/deploy/`. Sinon, depuis le poste de dev, à la racine du dépôt :

```bash
rsync -a --exclude node_modules --exclude .env --exclude data server/ ubuntu@<ip-vps>:/tmp/haythi-api-upload/
# puis sur le VPS : bash /tmp/haythi-api-upload/deploy/remote-setup.sh   (ou rsync -> /opt/haythi-api avec sudo)
```

## Variables d'environnement (`/opt/haythi-api/.env`, `chmod 600`)

| Variable | Valeur | Remarque |
|----------|--------|----------|
| `SESSION_SECRET` | chaîne aléatoire longue | **Obligatoire en production.** Sans elle l'API démarre mais l'API admin est désactivée (`admin API disabled` dans le journal). Générer : `openssl rand -base64 48`. Changer la valeur invalide toutes les sessions. |
| `ADMIN_ORIGIN` | `https://admin.haythi.mg` | Seule origine CORS autorisée avec cookies. Plusieurs valeurs séparées par des virgules. |
| `DATABASE_PATH` | `data/haythi.sqlite` | Relatif au `WorkingDirectory` du service (`/opt/haythi-api`) donc `/opt/haythi-api/data/haythi.sqlite`. Le dossier `data/` doit appartenir à `www-data`. |
| `NODE_ENV` | `production` | Cookie `Secure` actif. |

Le reste (`RESEND_*`, `ALLOWED_ORIGINS`, quotas) est inchangé : voir `server/.env.example`.

## Checklist

### 1. API (hôte, systemd)

- [ ] Mettre à jour `/opt/haythi-api` (code `server/` du dépôt, snippets inclus dans `/opt/haythi-api/deploy/`), **sans écraser `.env` ni `data/`**. `remote-setup.sh` (`server/deploy/` dans le dépôt, `/opt/haythi-api/deploy/` sur le VPS) exclut les deux du `rsync --delete`.
- [ ] Compléter `/opt/haythi-api/.env` avec `SESSION_SECRET`, `ADMIN_ORIGIN`, `DATABASE_PATH`.
- [ ] Installer les dépendances (modules natifs `better-sqlite3` et `argon2`) :

```bash
cd /opt/haythi-api && sudo -u www-data npm ci --omit=dev
sudo install -d -o www-data -g www-data -m 750 /opt/haythi-api/data
sudo systemctl restart haythi-contact
sudo journalctl -u haythi-contact -n 30 --no-pager
```

Le journal ne doit **pas** contenir `admin API disabled`.

- [ ] Vérifier la santé :

```bash
curl -fsS http://127.0.0.1:8787/healthz
```

Réponse attendue : `{"ok":true,"quota":{...}}`.

Sauvegarde quotidienne automatique, restauration et copie hors site : [sauvegarde-restauration.md](sauvegarde-restauration.md). Ne pas copier à la main la base avec `cp` : en mode WAL la copie peut être incohérente.

### 2. Proxy Apache admin

- [ ] Docker installé sur le VPS : `docker --version && docker compose version`.
- [ ] Certificat pour `admin.haythi.mg` (certbot ou certificat d'origine Cloudflare), puis adapter les chemins `SSLCertificateFile` du snippet.
- [ ] Installer le vhost :

```bash
sudo a2enmod proxy proxy_http headers ssl rewrite
sudo cp /opt/haythi-api/deploy/apache-admin.conf.snippet /etc/apache2/sites-available/admin.haythi.mg.conf
sudo a2ensite admin.haythi.mg
sudo apache2ctl configtest && sudo systemctl reload apache2
```

Le vhost envoie `/api/` vers `127.0.0.1:8787` et le reste vers `127.0.0.1:8090`. Nginx : reprendre les mêmes deux `location` en `proxy_pass`.

### 3. Création du compte admin (une seule fois)

L'email doit être celui de l'allowlist Cloudflare Access. Mot de passe : 12 caractères minimum.

```bash
cd /opt/haythi-api
sudo -u www-data node scripts/create-admin.js operateur@example.com 'MOT_DE_PASSE_LONG'
```

**Rotation (v1)** : la page Compte de l'UI ne propose volontairement que la déconnexion. Changer le mot de passe ou le secret TOTP se fait en relançant `create-admin.js` (même commande, même email) : cela remplace le hash du mot de passe **et** le secret TOTP, et supprime toutes les sessions. Rescanner le nouvel `otpauth://`.

Le script lit `/opt/haythi-api/.env` (donc `DATABASE_PATH`) via dotenv : lancer depuis `/opt/haythi-api`, avec le même utilisateur que le service pour que la base reste lisible par `www-data`.

- [ ] Scanner immédiatement l'URL `otpauth://` affichée dans une application TOTP : elle n'est **pas réaffichée**. Relancer la commande régénère mot de passe et secret TOTP, et invalide les sessions.
- [ ] Effacer l'historique shell si le mot de passe y figure : `history -d $(history 1 | awk '{print $1}')`.

### 4. Conteneur UI (Docker, port 8090 hôte)

`admin/` n'est pas dans `/opt/haythi-api` : le copier d'abord depuis le poste de dev, à la racine du dépôt :

```bash
rsync -a --exclude node_modules --exclude dist admin/ ubuntu@<ip-vps>:/tmp/haythi-admin-upload/
ssh ubuntu@<ip-vps> 'sudo mkdir -p /opt/haythi-admin && sudo rsync -a --delete /tmp/haythi-admin-upload/ /opt/haythi-admin/'
```

Puis sur le VPS :

```bash
cd /opt/haythi-admin
docker compose up -d --build
docker compose ps
curl -sI http://127.0.0.1:8090/ | head -5
```

Le compose publie `127.0.0.1:8090:8080` (hôte `8090` -> conteneur `8080`) : le conteneur n'est joignable que via Apache. L'image est `nginxinc/nginx-unprivileged` (nginx non-root, écoute sur 8080) et ne contient aucun secret.

### 5. DNS

- [ ] Cloudflare : enregistrement `admin` (A/AAAA vers le VPS), proxifié (nuage orange). Mode SSL/TLS : Full (strict).

### 6. Cloudflare Access

- [ ] Zero Trust > Access > Applications > Self-hosted, domaine `admin.haythi.mg`.
- [ ] Politique **Allow** avec une seule règle : *Emails* = email de l'opérateur (allowlist), aucune autre règle, pas de « Everyone ».
- [ ] **Obligatoire** : restreindre `admin.haythi.mg:443` aux plages IP Cloudflare (pare-feu hôte ou pare-feu du fournisseur). Sans cela, quiconque connaît l'IP du VPS contourne Cloudflare Access en appelant l'origine directement (l'API admin n'est alors protégée que par mot de passe + TOTP). Ne pas ouvrir 443 à `0.0.0.0/0` pour ce vhost.

Exemple avec `ufw` (plages à jour : <https://www.cloudflare.com/ips-v4> et `/ips-v6`). Si le même VPS sert aussi `haythi.mg` en 443 derrière Cloudflare, la règle s'applique à tout le port 443 (le site public est lui aussi proxifié) :

```bash
sudo ufw delete allow 443/tcp 2>/dev/null || true
# Deux appels curl (et -w '\\n') : sinon la dernière plage IPv4 fusionne avec la 1re IPv6
for ip in $(curl -fsS -w '\n' https://www.cloudflare.com/ips-v4; curl -fsS -w '\n' https://www.cloudflare.com/ips-v6); do
  [ -n "$ip" ] || continue
  sudo ufw allow proto tcp from "$ip" to any port 443 comment 'cloudflare'
done
sudo ufw status numbered
```


Vérifier (depuis une machine **hors** Cloudflare, par exemple le poste de dev) que l'origine directe est bloquée : la commande doit expirer ou être refusée, jamais renvoyer un certificat ni une page.

```bash
curl -skI --connect-timeout 5 --resolve admin.haythi.mg:443:<ip-vps> https://admin.haythi.mg/ ; echo "exit=$?"
```

Attendu : `exit=28` (timeout) ou `exit=7` (refusé), aucune ligne `HTTP/`. Par Cloudflare (`curl -sI https://admin.haythi.mg/`), la réponse doit toujours être la redirection Access (étape 9). Les plages Cloudflare changent rarement : revérifier la liste à chaque revue de sécurité.

### 7. Privacy et front (déjà dans le code)

Le texte de confidentialité (`src/components/Privacy.tsx`, mesure d'audience first-party agrégée) et le beacon (`src/analytics.ts`, `POST /api/t`) sont déjà dans le front. Ils sont déployés ensemble :

- [ ] `npm run build`, puis déployer `dist/` vers `/var/www/html`.
- [ ] Vérifier dans le navigateur que la page de confidentialité mentionne la mesure d'audience.

Tant que le proxy `/api/t` n'est pas activé (étape 8), le beacon reçoit un 404 du site, sans effet pour le visiteur.

### 8. Activer `/api/t` (public)

**Uniquement après l'étape 7** (privacy en ligne).

- [ ] Apache : coller le contenu de `/opt/haythi-api/deploy/apache-api-t.conf.snippet` dans le `<VirtualHost *:443>` de `haythi.mg` (fichier du site, souvent `/etc/apache2/sites-available/000-default-le-ssl.conf`), à côté de `<Location "/api/contact">`. Nginx : bloc `location = /api/t` de `/opt/haythi-api/deploy/nginx-api.conf.snippet`.

```bash
sudo apache2ctl configtest && sudo systemctl reload apache2
# Nginx : sudo nginx -t && sudo systemctl reload nginx
```

### 9. Vérifications (curl)

Santé API (depuis le VPS) :

```bash
curl -fsS http://127.0.0.1:8787/healthz
```

UI admin locale (conteneur) :

```bash
curl -sI http://127.0.0.1:8090/ | grep -iE '^(HTTP|x-robots-tag|content-security-policy)'
```

Attendu : `200`, `X-Robots-Tag: noindex, nofollow, noarchive`.

Cloudflare Access (depuis n'importe où, sans session) : doit rediriger vers la connexion Access, jamais servir l'UI.

```bash
curl -sI https://admin.haythi.mg/ | grep -iE '^(HTTP|location)'
curl -s -o /dev/null -w '%{http_code}\n' https://admin.haythi.mg/api/admin/me
```

Attendu : `302` avec `location: https://<équipe>.cloudflareaccess.com/...` ; `/api/admin/me` renvoie `302` (ou `403`), pas `401` ni JSON.

Admin sans session, en contournant Access depuis le VPS (teste Apache + API) :

```bash
curl -sk --resolve admin.haythi.mg:443:127.0.0.1 \
  -o /dev/null -w '%{http_code}\n' https://admin.haythi.mg/api/admin/me
```

Attendu : `401`.

Login (depuis le VPS, via Apache, contournant Access). Remplacer email, mot de passe et code TOTP à 6 chiffres :

```bash
curl -sk --resolve admin.haythi.mg:443:127.0.0.1 \
  -c /tmp/haythi-cj -D - -X POST https://admin.haythi.mg/api/admin/login \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://admin.haythi.mg' \
  -d '{"email":"operateur@example.com","password":"MOT_DE_PASSE_LONG","totp":"123456"}'
```

Attendu : `200 {"ok":true}` avec deux `Set-Cookie` (`haythi_admin` HttpOnly Secure SameSite=Strict, et `haythi_csrf`). Mauvais identifiants ou TOTP : `401 {"error":"invalid_credentials"}`. Puis :

```bash
curl -sk --resolve admin.haythi.mg:443:127.0.0.1 -b /tmp/haythi-cj \
  https://admin.haythi.mg/api/admin/me
curl -sk --resolve admin.haythi.mg:443:127.0.0.1 -b /tmp/haythi-cj \
  'https://admin.haythi.mg/api/admin/stats/visits?days=7'
rm -f /tmp/haythi-cj
```

Attendu : `{"email":"operateur@example.com"}` puis les stats de visites.

Beacon public `POST /api/t` (privacy déployée, étape 8 faite) :

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://haythi.mg/api/t \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://haythi.mg' \
  -d '{"path":"/","lang":"FR"}'
```

Attendu : `204`. Charge invalide : `422`. Origine non autorisée (`-H 'Origin: https://evil.example'`) : `403`. Méthode GET : bloquée par le proxy.

Contact inchangé :

```bash
curl -s -X POST https://haythi.mg/api/contact -H 'Content-Type: application/json' \
  -H 'Origin: https://haythi.mg' -d '{}'
```

Attendu : `422 {"ok":false,"error":"INVALID_PAYLOAD"}`.

Parcours complet (critères de réussite de la spec) : envoyer un lead de test depuis le formulaire, le voir dans le back-office, répondre (copie `contact@haythi.mg`), exporter, anonymiser, supprimer ; vérifier que les visites apparaissent après quelques chargements de `https://haythi.mg`.

## Page d'accueil pré-rendue (SEO)

À chaque publication, et à chaque démarrage, l'API écrit `/opt/haythi-api/data/site/index.html` : le HTML du build avec le contenu publié (français dans la page, FR et EN embarqués pour le rendu client). Le rendu vient de `server/render/`, produit par `npm run build`.

| Élément | Changement |
|---------|------------|
| Apache, vhost HTTPS `haythi.mg` | **À faire à la main** : coller `/opt/haythi-api/deploy/apache-site-published.conf.snippet` |
| systemd | Aucun : `data/` est déjà dans `ReadWritePaths`, aucun droit sur `/var/www/html` |
| `.env` | `PUBLIC_INDEX_PATH=/var/www/html/index.html` (ajouté par `deploy-vps.sh`) |
| Déploiement | Front copié avant le redémarrage de l'API |

```bash
sudo a2enmod rewrite headers proxy proxy_http
# après ajout du snippet dans le vhost :
sudo apache2ctl configtest && sudo systemctl reload apache2
```

Vérifications :

```bash
sudo journalctl -u haythi-contact -n 30 --no-pager | grep ' site '
curl -s https://haythi.mg/ | grep -c 'id="haythi-content"'          # 1 après une publication
curl -s -o /dev/null -w '%{http_code}\n' https://haythi.mg/api/content/FR   # 200 après publication FR
curl -s -o /dev/null -w '%{http_code}\n' https://haythi.mg/opt/haythi-api/data/haythi.sqlite  # jamais 200
```

La publication reste acquise si la régénération échoue ; l'éditeur le signale et le journal donne la cause :

| Code | Cause |
|------|-------|
| `bundle_unavailable` | `server/render/` absent : relancer `npm run build` puis le déploiement |
| `build_mismatch` | Front en ligne et bundle issus de builds différents : déployer les deux avec `deploy-vps.sh` |
| `render_failed` | Contenu publié que les composants ne savent pas rendre |
| `write_failed` | Droits ou disque sur `data/site/` |

Après un échec, l'ancienne page générée est conservée si elle vient du même build, sinon supprimée (retour au `index.html` statique). Après un déploiement du front seul ou une restauration de la base : `sudo systemctl restart haythi-contact`.

Retour arrière : retirer le bloc du vhost et recharger Apache.

## Dépannage rapide

| Symptôme | Cause probable |
|----------|----------------|
| `/api/admin/*` répond `404` | `SESSION_SECRET` absent : API admin désactivée. Voir `journalctl -u haythi-contact`. |
| Login OK mais `/me` renvoie `401` | Cookie `Secure` non accepté : accès en HTTP, ou `X-Forwarded-Proto` absent. |
| Erreur CORS dans l'UI | `ADMIN_ORIGIN` différent de l'origine réelle de l'UI. |
| Base vide après un déploiement | `data/` écrasé par un `rsync --delete` : l'exclure, restaurer la sauvegarde. |
| `/api/t` renvoie `403` | Origine ou referer hors `ALLOWED_ORIGINS`. |

## Pages légales

Mentions légales, conditions d'utilisation, conditions de vente et confidentialité se gèrent dans le back-office (Pages légales) : un brouillon et des versions publiées par langue (FR/EN). Seule la version publiée est servie, par `GET /api/legal/:type/:lang` (cache 60 s) ; les liens du pied de page viennent de `GET /api/legal` (cache 15 s) et n'apparaissent que pour les documents publiés. Les variables `{{company.…}}` viennent des Réglages du site.

Le site étant une application monopage, Apache doit renvoyer `index.html` pour les quatre chemins `/mentions-legales`, `/conditions-utilisation`, `/conditions-vente`, `/confidentialite` et relayer `/api/legal` vers l'API : voir `server/deploy/apache-legal-pages.conf.snippet`, puis `sudo apachectl configtest && sudo systemctl reload apache2`. Sans cette règle, les liens du pied de page donnent une erreur 404. Pensez aussi à ajouter ces URLs à `public/sitemap.xml` une fois les documents publiés.
