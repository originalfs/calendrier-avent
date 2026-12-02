// Contenu d'EXEMPLE des 24 cases et du mot d'accueil, utilisé au premier démarrage.
// Pour ton propre calendrier : place un fichier `seed.json` dans le dossier de données AVANT le premier
// démarrage (format : voir README), ou modifie tout ensuite depuis l'administration.
// Ce fichier n'est lu que par le serveur : rien n'est envoyé au navigateur avant l'ouverture d'une case.

const TODO = 'Texte personnel à compléter dans l\'administration.';

export const WELCOME_TEXT = [
  'Cette année, j\'avais envie de te préparer quelque chose d\'un peu différent.',
  'Alors je t\'ai construit un calendrier de l\'Avent, rien que pour toi.',
  'Chaque matin, une petite surprise t\'attendra ici. Parfois un cadeau, parfois un bon, parfois simplement quelques mots.',
  'J\'espère que ça rendra ton mois de décembre un peu plus doux.',
  'Je t\'aime ♡',
].join('\n\n');

export const SEED = [
  {
    day: 1, type: 'physical', title: 'Un roman',
    hint: 'Une nouvelle aventure t\'attend entre ces pages…',
    giftName: 'Le roman dont tu parles depuis des semaines.', available: true, festive: true,
  },
  {
    day: 2, type: 'physical', title: 'Masque hydratant',
    hint: 'Un petit nuage de douceur pour ta peau.',
    giftName: 'Masque en tissu hydratant.', available: true,
  },
  {
    day: 3, type: 'voucher', title: 'Soirée crêpes',
    hint: 'Ce soir, ça sent bon le sucre et le beurre.',
    message: 'Bon pour une soirée crêpes : je m\'occupe de la pâte, tu choisis les garnitures. Valable quand tu veux.',
  },
  {
    day: 4, type: 'physical', title: 'Baume à lèvres',
    hint: 'Un petit bouclier contre le froid de décembre.',
    giftName: 'Baume à lèvres au miel.', available: true,
  },
  {
    day: 5, type: 'physical', title: 'Thé de Noël',
    hint: 'Quelque chose de chaud pour les longues soirées.',
    giftName: 'Coffret de thé aux épices.', available: true,
  },
  {
    day: 6, type: 'voucher', title: 'Cinéma',
    hint: 'Pop-corn, plaid et grand écran.',
    message: 'Bon pour une soirée cinéma à deux. Tu choisis le film, je prépare le pop-corn, et on s\'installe sous le plaid.',
  },
  {
    day: 7, type: 'physical', title: 'Bougie',
    hint: 'Une petite lumière pour l\'hiver.',
    giftName: 'Bougie parfumée à la cannelle.', available: true,
  },
  {
    day: 8, type: 'voucher', title: 'Petit-déjeuner',
    hint: 'Demain matin, inutile de sortir du lit.',
    message: 'Bon pour un petit-déjeuner au lit. Tu choisis ce que tu veux manger et je m\'occupe du reste. À utiliser quand tu veux.',
  },
  {
    day: 9, type: 'physical', title: 'Chocolats',
    hint: 'Un péché mignon, juste pour toi.',
    giftName: 'Boîte de chocolats artisanaux.', available: true,
  },
  {
    day: 10, type: 'physical', title: 'Bouillotte',
    hint: 'Ton alliée contre les soirées glaciales.',
    giftName: 'Bouillotte toute douce.',
  },
  {
    day: 11, type: 'voucher', title: 'Livre au choix',
    hint: 'Ta prochaine aventure n\'attend que toi.',
    message: 'Une histoire d\'amour, un royaume fantastique, des dragons… Tu choisis, je régale ! Valable quand tu veux, sans date d\'expiration.',
  },
  {
    day: 12, type: 'physical', title: 'Plaid',
    hint: 'Attention, le chat risque de vouloir te le voler…',
    giftName: 'Plaid moelleux.',
  },
  {
    day: 13, type: 'note', title: 'Notre anecdote',
    hint: 'Il y a des moments qu\'on ne peut pas oublier…',
    message: TODO,
  },
  {
    day: 14, type: 'physical', title: 'Chaussettes',
    hint: 'Tes orteils vont passer le meilleur hiver de leur vie.',
    giftName: 'Grosses chaussettes en laine.',
  },
  {
    day: 15, type: 'physical', title: 'Crème pour les mains',
    hint: 'Un peu de douceur au bout des doigts.',
    giftName: 'Crème mains à l\'amande.',
  },
  {
    day: 16, type: 'voucher', title: 'Brunch',
    hint: 'Trop tard pour le petit-déjeuner, trop tôt pour le déjeuner.',
    message: 'Bon pour un brunch en amoureux dans un endroit sympa. Je m\'occupe de trouver l\'adresse et de l\'organisation.',
  },
  {
    day: 17, type: 'physical', title: 'Mug',
    hint: 'Pour tes boissons chaudes préférées.',
    giftName: 'Mug illustré.',
  },
  {
    day: 18, type: 'note', title: 'Petit mot amoureux',
    hint: 'Quelque chose que j\'aime chez toi…',
    message: TODO,
  },
  {
    day: 19, type: 'physical', title: 'Puzzle',
    hint: 'Mille petites pièces pour un dimanche tranquille.',
    giftName: 'Puzzle de 1000 pièces.',
  },
  {
    day: 20, type: 'physical', title: 'Souvenir de voyage',
    hint: 'Loin d\'ici, mais tout près de nous.',
    giftName: 'Album photo de notre dernier voyage.', festive: true,
  },
  {
    day: 21, type: 'physical', title: 'Marque-page',
    hint: 'Pour ne plus jamais perdre le fil de tes histoires.',
    giftName: 'Marque-page illustré.',
  },
  {
    day: 22, type: 'note', title: 'Petit mot surprise',
    hint: 'Quelques mots, rien que pour toi…',
    message: TODO,
  },
  {
    day: 23, type: 'physical', title: 'Boule à neige',
    hint: 'Un petit hiver à garder sur ta table de nuit.',
    giftName: 'Boule à neige.',
  },
  {
    day: 24, type: 'physical', title: 'Pyjama',
    hint: 'De quoi passer Noël bien au chaud.',
    giftName: 'Pyjama de Noël.',
    message: 'Joyeux Noël mon amour ♡\n\nMerci de partager tous ces petits moments avec moi.',
    festive: true,
  },
];

export const PLACEHOLDER_TEXT = TODO;
