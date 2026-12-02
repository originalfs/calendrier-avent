<p align="center">
  <img src="docs/images/banner.jpg" alt="24 surprises pour toi : un calendrier de l'Avent fait main" width="100%">
</p>

<p align="center">
  <img alt="Node 24" src="https://img.shields.io/badge/Node-24-2b5e46?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-intégré-86203a?style=flat-square&logo=sqlite&logoColor=white">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-1%20conteneur-1c2442?style=flat-square&logo=docker&logoColor=white">
  <img alt="Dépendances npm" src="https://img.shields.io/badge/dépendances%20npm-0-c99a3f?style=flat-square">
  <img alt="Tests" src="https://img.shields.io/badge/tests-40%20✓-2b5e46?style=flat-square">
</p>

<p align="center"><i>Un calendrier de l'Avent numérique, pour offrir une surprise par jour à quelqu'un qu'on aime :<br>
un cadeau à aller réclamer, un bon à utiliser quand elle veut, ou simplement quelques mots.</i></p>

---

## L'histoire

Les cadeaux étaient beaucoup trop gros pour le calendrier de l'Avent en carton, et certains colis
n'étaient même pas encore arrivés. Alors plutôt que d'abandonner l'idée, j'en ai construit un :
24 vraies petites portes à ouvrir chaque matin depuis son téléphone, une ambiance de Noël un peu
féerique, et dans les coulisses un tableau de bord pour réorganiser les surprises au gré des
livraisons… sans qu'elle s'en aperçoive.

## Aperçu

| Le calendrier | Une porte s'ouvre | Un petit mot |
|:---:|:---:|:---:|
| <img src="docs/images/home.jpg" width="250"> | <img src="docs/images/gift.jpg" width="250"> | <img src="docs/images/note.jpg" width="250"> |
| **Un bon cadeau** | **Le 24 décembre** | **L'écran d'accueil** |
| <img src="docs/images/voucher.jpg" width="250"> | <img src="docs/images/noel.jpg" width="250"> | <img src="docs/images/welcome.jpg" width="250"> |
| **Un indice, la veille** | **Les coulisses** | **Glisser-déposer** |
| <img src="docs/images/hint.jpg" width="250"> | <img src="docs/images/admin.jpg" width="250"> | <img src="docs/images/admin-drag.jpg" width="250"> |

## Ce qu'elle voit

- 🚪 **24 portes** numérotées dans le désordre, comme un vrai calendrier, qui pivotent sur leurs gonds.
- 🕘 Chaque porte s'ouvre **le jour J à 9 h** (heure de Bruxelles, réglable). Les jours passés restent
  ouvrables, les portes déjà ouvertes se revisitent à volonté.
- 🎁 **Trois types de surprises**, chacune avec son animation :
  - **cadeau** : le paquet tremble, le couvercle saute, gerbe de paillettes dorées, puis
    « Ta surprise est prête ! Demande ton cadeau à … ♡ » ;
  - **bon cadeau** : un vrai ticket numéroté, affiché tout de suite, utilisable quand elle veut ;
  - **petit mot** : une enveloppe s'ouvre, une lettre se déplie, des cœurs s'envolent.
- 🔮 Un **indice** mystérieux la veille de chaque porte.
- 💌 Un **mot d'accueil** animé à la première visite.
- ✨ Neige, guirlande lumineuse, barre de progression, compte à rebours, « J-15 avant Noël »,
  et un **final spécial le 24** (pluie d'étoiles, « Joyeux Noël »).
- 📱 Pensé pour le téléphone, s'installe sur l'écran d'accueil (PWA), respecte « Réduire les animations ».

## Ce que tu peux faire (en coulisses, sur `/admin`)

- 📦 **Suivre les colis** : chaque cadeau est « reçu » ou « en attente de livraison ». Les prochaines
  cases à risque s'affichent en haut, avec un échange suggéré en un clic.
- ↕️ **Réorganiser par glisser-déposer** (au doigt ou à la souris, avec annulation). L'indice, le contenu,
  l'animation et la photo suivent la surprise ; les dates restent fixes.
- ✏️ Modifier titres, indices, messages, mot d'accueil, ajouter une photo, **prévisualiser** sans rien enregistrer.
- 🔓 Autoriser l'**ouverture anticipée** d'une seule case, ou **réinitialiser** une ouverture par erreur.
- 🛡️ Les **cases déjà ouvertes sont protégées** contre les modifications accidentelles.
- 🤫 **Discrétion totale** : elle ne voit jamais la disponibilité d'un cadeau, l'état d'un bon ni tes
  réorganisations. Un cadeau pas encore livré s'ouvre exactement comme les autres.

## Démarrage rapide

```sh
git clone <ce dépôt> calendrier-avent && cd calendrier-avent
cp .env.example .env && chmod 600 .env      # puis choisis ADMIN_PASSWORD (12 caractères min.) et FROM_NAME
mkdir -p data && sudo chown 1001:100 data    # le conteneur tourne en utilisateur non root (UID 1001)
docker compose up -d --build                 # les tests tournent pendant le build
```

- Calendrier : `http://<ton-serveur>:8086/`
- Administration : `http://<ton-serveur>:8086/admin`

> [!IMPORTANT]
> Mets un **reverse proxy HTTPS** devant (Caddy, Traefik, `tailscale serve`…) et garde-le dans un
> réseau privé ou un VPN. Le calendrier n'a pas de compte utilisateur : quiconque a l'adresse peut
> ouvrir les portes du jour.

<details>
<summary><b>Exemple : accès privé via Tailscale, sans ouvrir de port</b></summary>

Retire la section `ports` (ou utilise un `compose.override.yaml` avec `ports: !reset []`), branche le
conteneur sur le même réseau Docker que ton conteneur Tailscale, puis :

```sh
docker exec tailscale tailscale serve --bg --https=8086 http://calendrier-avent:8080
```

Le calendrier est alors servi en HTTPS sur `https://<machine>.<tailnet>.ts.net:8086`, visible uniquement
des appareils de ton tailnet (ou d'un nœud partagé).
</details>

## Personnaliser

**Le plus simple** : démarre avec le contenu d'exemple, puis modifie tout dans `/admin`.

**Ou prépare ton contenu à l'avance** : avant le premier démarrage, place un `seed.json` dans le dossier
de données (`data/seed.json`). Il n'est lu qu'à la création de la base, et il est ignoré par git.

```json
{
  "welcomeText": "Cette année, j'avais envie de te préparer quelque chose d'un peu différent…\n\nJe t'aime ♡",
  "surprises": [
    { "day": 1, "type": "physical", "title": "Un roman", "hint": "Une nouvelle aventure t'attend…",
      "giftName": "Le roman dont tu parles depuis des semaines.", "available": true, "festive": true },
    { "day": 2, "type": "voucher", "title": "Soirée crêpes", "hint": "Ça sent bon le sucre…",
      "message": "Bon pour une soirée crêpes. Valable quand tu veux." },
    { "day": 3, "type": "note", "title": "Notre anecdote", "hint": "Il y a des moments qu'on n'oublie pas…",
      "message": "Tu te souviens… ?" }
  ]
}
```

Il faut exactement 24 surprises (jours 1 à 24). `type` : `physical`, `voucher` ou `note`. Une ligne vide
(`\n\n`) sépare deux paragraphes. Le contenu d'exemple complet est dans [`server/seed.js`](server/seed.js).

### Configuration (`.env`)

| Variable | Défaut | Rôle |
|---|---|---|
| `ADMIN_PASSWORD` | *(obligatoire)* | Mot de passe de `/admin`, 12 caractères minimum |
| `FROM_NAME` | `Flo` | Ta signature : « Avec tout mon amour, … », « Demande ton cadeau à … » |
| `CALENDAR_YEAR` | `2026` | Année du calendrier |
| `CALENDAR_TZ` | `Europe/Brussels` | Fuseau des ouvertures |
| `UNLOCK_HOUR` | `9` | Heure d'ouverture quotidienne |
| `HOST_PORT` | `8086` | Port publié sur l'hôte |
| `DATA_PATH` | `./data` | Dossier de la base SQLite et des photos |
| `TRUST_PROXY` | `true` | Prendre en compte `X-Forwarded-For` / `-Proto` du reverse proxy |
| `COOKIE_SECURE` | `auto` | Cookie admin `Secure` (`auto` : si le proxy annonce HTTPS) |

Mode d'emploi détaillé des coulisses : [`docs/ADMIN.md`](docs/ADMIN.md).

## Sous le capot

```
téléphone ──HTTPS──▶ reverse proxy ──▶ calendrier-avent:8080 (Node 24)
                                         ├─ API publique   : état des portes, ouverture (règles côté serveur)
                                         ├─ API admin      : session + CSRF
                                         └─ /data          : calendrier.sqlite (WAL), images/
```

- **Zéro dépendance npm** : `node:http`, `node:sqlite`, `node:crypto` et `node:test` suffisent.
  Interface en HTML/CSS/JS sans étape de build, polices auto-hébergées (Cormorant, Lora, Pinyon Script).
- **Les règles sont côté serveur** : changer l'heure du téléphone n'ouvre rien. Le contenu d'une case
  n'est envoyé qu'au moment où elle l'ouvre, et ne figure dans aucun fichier JavaScript.
- **Sécurité** : mot de passe uniquement dans `.env`, session aléatoire stockée hachée, cookie
  `HttpOnly` + `SameSite=Strict`, jeton CSRF, blocage après 5 essais ratés, CSP stricte sans script
  inline, aucune requête externe ni télémétrie.
- **Conteneur durci** : utilisateur non root, système de fichiers en lecture seule, `cap_drop: ALL`,
  `no-new-privileges`, 128 Mo de RAM max (environ 20 Mo en pratique).
- **PWA** : le service worker ne met en cache que l'habillage, jamais l'API ni les surprises.

## Tests

```sh
docker run --rm -v "$PWD":/app:ro -w /app node:24-slim node --test "tests/*.test.js"
```

40 tests, exécutés aussi à chaque `docker build`. Ils couvrent entre autres : refus à 8 h 59 et
ouverture à 9 h pile, cases passées et futures, ouverture anticipée d'une seule case, absence de fuite
(API, fichiers statiques, photos), discrétion sur les livraisons et les réorganisations, glisser-déposer,
protection des cases ouvertes, CSRF, limitation des tentatives de connexion et persistance après
redémarrage.

Pour développer avec une horloge simulée :

```sh
DEV_NOW=2026-12-10T10:00:00+01:00 DEV_OPEN=1,2,3 node scripts/dev-server.js   # mot de passe admin : developpement-local
```

## Sauvegarde et mise à jour

- **Sauvegarde** : tout est dans `DATA_PATH`. Copie à chaud cohérente :
  `docker exec calendrier-avent node -e "new (require('node:sqlite').DatabaseSync)('/data/calendrier.sqlite').exec(\"VACUUM INTO '/data/sauvegarde.sqlite'\")"`.
  L'admin propose aussi un export JSON.
- **Mise à jour** : `git pull && docker compose up -d --build`. Les données restent dans `/data`, et le
  schéma de la base migre tout seul.

## Crédits

Fait avec beaucoup d'amour et un peu de Node, pour décembre 2026.
Polices [Cormorant Garamond](https://fonts.google.com/specimen/Cormorant+Garamond),
[Lora](https://fonts.google.com/specimen/Lora) et
[Pinyon Script](https://fonts.google.com/specimen/Pinyon+Script) sous licence SIL Open Font License.
Code sous licence [MIT](LICENSE).
