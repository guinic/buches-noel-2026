# Les bûches de Manon — page de commande (Noël 2026)

Page de commande des bûches (Passion, Intense, Douceur, en 4 ou 8 personnes), hébergée sur
GitHub Pages. Les commandes sont enregistrées dans un Google Sheet privé par un script Apps
Script. Aucune donnée client ne transite par ce dépôt.

- **Installer** : [docs/guide-installation.md](docs/guide-installation.md)
- **Conception** : [docs/2026-11-27-commande-buches-design.md](docs/2026-11-27-commande-buches-design.md)

## Structure

| Fichier | Rôle |
|---|---|
| `index.html`, `css/style.css` | la page |
| `js/config.js` | URL du script, contact, textes et photos des bûches |
| `js/app.js` | affichage, panier, envoi |
| `js/panier.js` | calculs et vérifications (sans DOM, testés) |
| `js/api.js`, `js/mock.js` | appel au script, ou faux serveur si `scriptUrl` est vide |
| `apps-script/Code.gs` | script à coller dans le Google Sheet |
| `tests/` | tests Node (`npm test`) |

## Développement

```powershell
npm test
```

```powershell
python -m http.server 8080
```

Ensuite, ouvrez <http://localhost:8080>. Tant que `scriptUrl` est vide, la page utilise un faux
serveur. Pour l'utiliser alors qu'une URL est configurée, ajoutez `?apercu` à l'adresse.

Scénarios d'une nouvelle commande :

- `?demo=epuise`
- `?demo=stock`
- `?demo=reseau`
- `?demo=ferme`
- `?demo=indispo`

Scénarios de modification (avec `&apercu`) :

- `?modifier=demo`
- `?modifier=payee`
- `?modifier=annulee`
- `?modifier=ferme`
- `?modifier=inconnu`
