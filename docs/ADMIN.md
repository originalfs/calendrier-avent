# Administration : mode d'emploi rapide

Adresse : `/admin` sur le même hôte que le calendrier. Mot de passe : `ADMIN_PASSWORD` dans `.env`
(à ranger dans ton gestionnaire de mots de passe). La session dure 7 jours. Tout est enregistré aussitôt en
base : aucun redéploiement, aucun redémarrage.

**Rien de ce que tu vois ici n'est visible par elle** : disponibilité, colis en attente, version
papier des bons, réorganisations, journal.

## En haut : « Prochains cadeaux en attente de livraison »

Les cases non ouvertes dont le cadeau n'est pas encore en ta possession, par date. Bordure rouge :
moins de 2 jours ; orange : moins de 5.

- **Reçu ✓** : le colis est arrivé.
- **Échanger avec le N (…)** : propose la première case plus tardive sans souci de livraison
  (bon, petit mot déjà écrit, cadeau en main). Un clic, une confirmation.

Puis **À faire** : petits mots encore à écrire, cadeaux ouverts à remettre, bons ouverts dont la
version papier n'est pas prête, ouvertures anticipées en attente.

## Le calendrier : réorganiser

- **Glisser-déposer** : attrape la poignée ⠿ d'une case non ouverte et lâche-la sur une autre date.
  Les dates restent fixes ; les surprises entre les deux se décalent d'un jour. Fonctionne au doigt
  (iPhone, Android) et à la souris. Un bouton **Annuler** apparaît 8 secondes.
- Tout voyage avec la surprise : titre, indice, contenu, nom du cadeau, animation (effet festif),
  photo, suivi (reçu, papier prêt…). Restent attachées à la date : l'ouverture et l'autorisation
  d'ouverture anticipée.
- Les cases ouvertes (🔒) ne bougent jamais, et rien ne peut être déplacé sur elles.
- **Reçu ?** sur une carte : marque le cadeau comme arrivé.

## Une case (toucher la carte)

| Zone | Contenu |
|---|---|
| Surprise (ce qu'elle verra) | Type, titre, indice, message, nom du cadeau, effet festif, photo. **Protégé si la case est ouverte** : bouton « Corriger quand même » + confirmation. |
| Suivi (toi seul) | Cadeau : reçu / remis / révéler le nom. Bon : version papier prête / utilisé. Toujours modifiable. |
| Prévisualiser | La révélation telle qu'elle la verra, avec le formulaire en cours. N'ouvre rien, n'écrit rien. |
| Échanger avec la case | Intervertit deux surprises non ouvertes. |
| Déplacer vers le | Comme le glisser-déposer, sans le geste. |
| Ouverture anticipée | Débloque **cette case seulement**, tout de suite. |
| Réinitialiser l'ouverture | Après confirmation, la porte redevient fermée. |

## Écran d'accueil et indices

- Modifier le mot d'accueil, le prévisualiser, le réafficher à sa prochaine visite. Tes visites
  connecté à l'admin (même navigateur) ne le « consomment » pas.
- Indices : « la veille seulement » (par défaut, réorganisations invisibles) ou « tous visibles ».

## Astuces

- **Tester sans rien gâcher** : connecte-toi à l'admin *dans le même navigateur* avant de visiter le
  calendrier. Ta visite ne consommera pas l'écran d'accueil. N'ouvre pas les portes : utilise
  « Prévisualiser ». En cas d'erreur, « Réinitialiser l'ouverture » et « Le réafficher à sa prochaine
  visite » réparent tout.
- **Installer sur son iPhone** : Safari → Partager → « Sur l'écran d'accueil ». Le nom sous l'icône est
  modifiable à ce moment-là.
- Les petits mots encore marqués « à compléter » sont signalés en haut de l'admin.
