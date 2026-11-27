// Réglages de la page. Les PRIX et le STOCK ne sont pas ici : ils viennent du
// Google Sheet (onglet « Paramètres »), pour pouvoir les changer sans toucher au site.

export const CONFIG = {
  // URL de l'application web Apps Script (Déployer → Gérer les déploiements → URL).
  // Vide = aperçu local avec un faux serveur (js/mock.js), rien n'est enregistré.
  scriptUrl: 'https://script.google.com/macros/s/AKfycbzI52xoX_EMDLIkeyGM4AnXRTGXw8iA-xPkuLtssRbPSXJJauwbUfIZ0DXK_vvnINk/exec',

  // Affiché en cas de problème. Laisser vide pour ne rien afficher.
  contact: {
    telephone: '',
    email: '',
  },

  retrait: {
    resume: 'Jeudi 24 décembre, en journée, à Liège (Belle-Île)',
    conservation: 'Les bûches se conservent 2 jours au réfrigérateur.',
  },

  buches: [
    {
      cle: 'passion',
      nom: 'Passion',
      accroche: 'Exotique, légère et fruitée',
      description:
        'Une mousse légère à la vanille de Madagascar, un confit mangue, un crémeux passion, un biscuit moelleux coco et un croustillant coco.',
      allergenes: 'lait (lactose), porc (gélatine), œufs, fruits à coque (coco)',
      photo: 'images/passion-photo.jpg',
      coupe: 'images/passion-coupe.jpg',
      altPhoto: 'Bûche Passion au glaçage mangue brillant, décorée de chantilly et de lamelles de mangue',
      altCoupe: 'Croquis en coupe de la bûche Passion : ganache vanille, confit mangue passion, crémeux passion, mousse vanille, biscuit et croustillant sablé',
      formats: [
        { id: 'passion-4', libelle: '4 personnes' },
        { id: 'passion-8', libelle: '8 personnes' },
      ],
    },
    {
      cle: 'intense',
      nom: 'Intense',
      accroche: 'Pour les plus gourmands',
      description:
        'Un croustillant chocolat, un brownie chocolat, un crémeux vanille, un praliné noisette fleur de sel, une mousse au chocolat intense et un glaçage miroir chocolat.',
      allergenes: 'lait (lactose), porc (gélatine), œufs, fruits à coque (noisette)',
      photo: 'images/intense-photo.jpg',
      coupe: 'images/intense-coupe.jpg',
      altPhoto: 'Bûche Intense au glaçage miroir chocolat, décorée de tuiles de chocolat',
      altCoupe: 'Croquis en coupe de la bûche Intense : tuile chocolat, praliné, crémeux vanille, mousse chocolat intense, biscuit chocolat et croustillant praliné',
      formats: [
        { id: 'intense-4', libelle: '4 personnes' },
        { id: 'intense-8', libelle: '8 personnes' },
      ],
    },
    {
      cle: 'douceur',
      nom: 'Douceur',
      accroche: 'Une fin de repas tout en légèreté',
      description:
        'Une mousse légère à la vanille, un crémeux caramel, un confit poire avec compote de poires fraîches, un biscuit moelleux vanille pécan et un croustillant pécan chocolat.',
      allergenes: 'lait (lactose), porc (gélatine), fruits à coque (pécan), œufs',
      photo: 'images/douceur-photo.jpg',
      coupe: 'images/douceur-coupe.jpg',
      altPhoto: 'Bûche Douceur blanche et veloutée, décorée de chantilly, de lamelles de poire et de noix de pécan',
      altCoupe: 'Croquis en coupe de la bûche Douceur : ganache vanille, confit poire, brunoise de poire, caramel onctueux, mousse vanille, biscuit et croustillant pécan',
      formats: [
        { id: 'douceur-4', libelle: '4 personnes' },
        { id: 'douceur-8', libelle: '8 personnes' },
      ],
    },
  ],
};
