# Run n8n on your Windows server

Three files start n8n and load the scoring workflow. You need: Windows, Node.js 20 or newer, and internet access for the first install.

| File | What it does |
|---|---|
| `config.cmd` | Your settings: server IP, port, sheet CSV URL, optional webhook |
| `start-n8n.cmd` | Checks Node, installs n8n if missing, starts n8n, writes `logs\n8n.log` |
| `import-workflow.cmd` | Loads `../n8n-food-ranking.json` into that n8n |

`start-n8n.cmd /check` prints the settings, the Node version and the n8n version, then stops. It changes nothing. Run this first.

## Steps

1. Put the three files in one folder on the server. Keep `n8n-food-ranking.json` one folder up, as it is here.
2. Open `config.cmd` in Notepad. Set `SERVER_IP` and `PORT`. Leave the rest for now.
3. Make the sheet readable by n8n:
   - In Google Sheets: **File → Share → Publish to web → select the `clean_data` tab → CSV → Publish**.
   - Copy the link into `N8N_SHEET_CSV_URL`.
   - A published sheet is open to anyone who has the link. That is fine for this shop data.
4. Double-click `start-n8n.cmd`. First run installs n8n, which takes a few minutes.
5. Open `http://<SERVER_IP>:<PORT>` in a browser. Create the owner account. n8n has no basic auth; the owner account is the login.
6. Open a second Command Prompt in the same folder and run `import-workflow.cmd`.
7. In n8n: open **AI Food Assistant — Ari top 3**, press **Execute Workflow**, and look at the last node. You get 3 items with `rank`, `name` and `total_100`.
8. Keep the run: the **Executions** tab shows the time and status. Take the screenshot here. This is the proof the exam asks for.
9. Press **Save**, then switch **Active** on. The schedule then runs every day at 09:00.

## Open the port (only if you need access from another machine)

Run once in an Administrator Command Prompt, with your real port:

```
netsh advfirewall firewall add rule name="n8n 5678" dir=in action=allow protocol=TCP localport=5678
```

n8n has no password on the network layer, only its own login. Do not open port 5678 to the whole internet without HTTPS. For a public address, put n8n behind a reverse proxy with a certificate (Caddy or Nginx), set `N8N_SECURE_COOKIE=true`, and set `SERVER_IP` to that domain name.

## Notes and limits

- The workflow reads the sheet over the public CSV link, so it needs no Google login. If the sheet is private, the first node fails with an error.
- `N8N_SECURE_COOKIE=false` lets you log in over plain `http://` on a LAN address. It also sends the login cookie in clear text. Use HTTPS when the server is not on your own network.
- Change `N8N_SECURE_COOKIE` in `config.cmd` only. `start-n8n.cmd` reads it.
- The last node, "Post top 3 to webhook (optional)", is off. Turn it on and set `N8N_RESULT_WEBHOOK` if you want the result sent to Slack, Telegram or Discord.
- I did not run these files on a server. I checked the settings load and the scoring code, nothing more. Send me the server IP and the log output if a step fails.
- If a node shows a red mark after import, click it and re-pick the option it names. n8n node options differ a little between versions.
