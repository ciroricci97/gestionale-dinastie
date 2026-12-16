# Gestionale Dinastie — NIGHTFALL RP V2

App Node senza dipendenze: login/registrazione nome+password+dinastia, primo account = Creatore/Admin/Gestore di tutte le 9 dinastie, vendite a 30/pezzo con split automatico 40% player / 60% dinastia (da consegnare), depositi/prelievi con giacenza, storico. Dati in `data.json` (cartella `DATA_DIR` se impostata).

Admin per dinastia: Angeli/Angeli d'ombra/Demoni = Lucifer, Vampiri = Alucard, Ghoul = Krazul Mortorex, Necromanti = Midnight, Draghi = ALDUIN, Lycan = FENRATH, Cyborg = VEX-9. Login sempre con l'unico account (es. LUCIFER).

## Locale
```bash
cd gestionale-render
npm start
# http://localhost:3000
```

## Render (link pubblico per i player)
1. Carica questa cartella su un repo GitHub pubblico (o usa lo zip allegato).
2. Render Dashboard → New → Web Service → collega il repo.
3. Runtime Node, Build Command: `npm install`, Start Command: `npm start`, piano Free. Oppure New → Blueprint usando `render.yaml`.
4. Deploy: Render dà il link `https://gestionale-dinastie.onrender.com` da incollare su Discord.
5. Apri il link e crea TU il primo account (LUCIFER + tua password): diventi Admin/Gestore. Poi i player si registrano dal link con nome in game, password e dinastia.

⚠️ Piano gratuito Render: il filesystem è effimero, `data.json` può azzerarsi a ogni redeploy/riavvio. Per dati permanenti serve un disco persistente Render (a pagamento) impostando `DATA_DIR` sul mount, o un database esterno. Finché non ci sono movimenti veri, nessun dato si perde.
