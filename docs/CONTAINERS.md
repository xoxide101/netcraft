# Run NetCraft in a container

This guide shows how to put NetCraft on a server, a Docker host, a QNAP NAS or
a Synology NAS. It also lists the web server that each job needs.

The short answer: NetCraft is static files. You need a web server, not a
database. A live scan also needs PluginsCraft and PHP. Ping, trace and SNMP
need the small probe and Node.

## 1. What each part needs

| Part | Software | Needed? |
| --- | --- | --- |
| The map page | Any static web server: nginx, Apache, Caddy, `python3 -m http.server` | Yes |
| The live scan | PluginsCraft and PHP 8 or later | For a real scan |
| Ping, trace, SNMP, Wake-on-LAN | Node 18 or later, plus `ping`, `traceroute` and `snmp` | For those jobs |
| Shared live board | Node 18 or later and `server.js` | No, optional |
| Database | None | No |

NetCraft keeps the boards in the browser. It has no server-side database, no
MySQL, no Postgres and no Redis. Do not install one.

PluginsCraft keeps its own data in its `data/` folder. Back up that folder.

## 2. Folder layout

The page looks for the scanner at `../pluginscraft/`. Put both folders under
one web root:

```
/craft/
  netcraft/       this folder
  pluginscraft/   the scanner
```

Open `http://your-server/craft/netcraft/`. This layout needs no setting.

If PluginsCraft is at another address, give the address one time:

```
http://your-server/craft/netcraft/?api=http://your-server/craft/pluginscraft/
```

The page keeps the address in the browser. Open the page with `?api=` and no
value to clear it.

## 3. A web server in general

For the map alone, any web server that sends the files with the right type is
enough. The page uses ES modules, so it must be served over HTTP. Do not open
`index.html` as a `file://` page.

For a test on a computer:

```
cd /srv/craft
python3 -m http.server 8088
```

Open `http://localhost:8088/netcraft/`. The scanner guess `../pluginscraft/`
now points to `/pluginscraft/`.

For a server, use nginx or Apache. This nginx example serves both folders:

```nginx
server {
    listen 80;
    server_name netcraft.lan;
    root /srv/craft;
    index index.html index.php;

    location /netcraft/ {
        try_files $uri $uri/ =404;
    }

    location /pluginscraft/ {
        try_files $uri $uri/ /pluginscraft/index.php?$query_string;
    }

    location ~ \.php$ {
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
    }

    location ~* \.wasm$ {
        types { application/wasm wasm; }
        try_files $uri =404;
    }
}
```

With this example the URL is `http://netcraft.lan/netcraft/`. The API guess is
`http://netcraft.lan/pluginscraft/`, which is correct.

Apache needs no rewrite rule. Copy the folders under the document root and
enable PHP. The official `php:8.3-apache` image does this for you.

The `.wasm` file must come with `Content-Type: application/wasm`. If nginx
sends it as `application/octet-stream`, add the `location ~* \.wasm$` block
above.

### HTTPS

Use HTTPS if other people can reach the site. If the page is HTTPS, the scan
API and the probe must also be HTTPS. A browser blocks an HTTPS page from
calling an HTTP address. This is a mixed-content block, not a NetCraft fault.

Put nginx, Caddy or your NAS reverse proxy in front and give both names a
certificate.

## 4. Docker

The repository has a `compose.yaml`. It starts one web container with PHP and
Apache. The probe is optional and has its own profile.

### Start the web page

```
git clone https://github.com/xoxide101/netcraft.git
cd netcraft
docker compose up -d
```

Open `http://your-host:8088/craft/netcraft/`.

The compose file mounts:

- this folder at `/var/www/html/craft/netcraft`, read-only;
- `../pluginscraft` at `/var/www/html/craft/pluginscraft`.

If PluginsCraft is somewhere else, copy `.env.example` to `.env` and set the
path:

```
PLUGINSCRAFT_DIR=/srv/craft/pluginscraft
```

Then run `docker compose up -d` again.

If there is no PluginsCraft folder, Docker makes an empty one. The map still
opens and **Use sample** works. A real scan will not work.

### Use another port

```
WEB_PORT=9090 docker compose up -d
```

### Start the probe too

```
docker compose --profile probe up -d --build
```

The probe image installs `ping`, `traceroute` and `snmp`. The service gets
`CAP_NET_RAW`, which ping and traceroute need.

Open **Probe…** in NetCraft and set the address to the host, not `localhost`:

```
http://192.168.1.20:7077
```

`127.0.0.1` in your browser means your own computer, not the container. This
is the most common mistake.

Test the probe from a browser or with curl:

```
curl http://192.168.1.20:7077/health
```

The answer must have `"ok": true`.

### Data and permissions

The web container writes nothing to the NetCraft folder. PluginsCraft writes
its `data/` folder. Give the Apache user, UID 33, write access:

```
sudo chown -R 33:33 /srv/craft/pluginscraft/data
```

If the folder does not exist yet, make it first:

```
sudo mkdir -p /srv/craft/pluginscraft/data
sudo chown -R 33:33 /srv/craft/pluginscraft/data
```

### Update

```
git pull
docker compose pull
docker compose up -d --build
```

Your boards are in the browser, so an update does not touch them.

### Logs and state

```
docker compose ps
docker compose logs -f web
docker compose logs -f probe
```

## 5. QNAP (Container Station)

1. Install **Container Station** from App Center.
2. Make a shared folder, for example `/share/Container/netcraft-app`.
3. Put NetCraft in `/share/Container/netcraft-app/netcraft`.
4. Put PluginsCraft in `/share/Container/netcraft-app/pluginscraft`.
5. Open Container Station, then **Applications** (the name can differ a
   little), then **Create**.
6. Paste the `compose.yaml` text.
7. Set the host paths to the real QNAP paths:

```
NETCRAFT_DIR=/share/Container/netcraft-app/netcraft
PLUGINSCRAFT_DIR=/share/Container/netcraft-app/pluginscraft
WEB_PORT=8088
```

8. Create the application.

Open `http://QNAP-IP:8088/craft/netcraft/`.

Use 8088, not 8080. QTS often uses 8080 for its own web page.

If Container Station cannot build the probe, start only the web part. Run the
probe on a computer that can reach the LAN:

```
HOST=0.0.0.0 node probe/probe.mjs
```

Or use SSH and build on the NAS:

```
cd /share/Container/netcraft-app/netcraft
sudo docker compose --profile probe up -d --build
```

Give PluginsCraft write access over SSH:

```
sudo chown -R 33:33 /share/Container/netcraft-app/pluginscraft/data
```

Allow TCP 8088 in the QNAP firewall. Do not open 7077 to the internet.

The real path can be `/share/CACHEDEV1_DATA/Container/...` on some models. Use
the path that File Station shows in **Properties**.

## 6. Synology (Container Manager)

1. Install **Container Manager** from Package Center. On DSM 6 it is called
   **Docker**.
2. Make a folder, for example `/volume1/docker/netcraft`.
3. Put NetCraft in `/volume1/docker/netcraft/netcraft`.
4. Put PluginsCraft in `/volume1/docker/netcraft/pluginscraft`.
5. Open Container Manager, then **Project**, then **Create**.
6. Set the path to `/volume1/docker/netcraft`.
7. Choose **Create compose.yaml** and paste the file, or upload it.
8. Set the paths:

```
NETCRAFT_DIR=/volume1/docker/netcraft/netcraft
PLUGINSCRAFT_DIR=/volume1/docker/netcraft/pluginscraft
WEB_PORT=8088
```

9. Build and start the project.

Open `http://SYNOLOGY-IP:8088/craft/netcraft/`.

If the web interface cannot build the probe, use SSH:

```
cd /volume1/docker/netcraft
sudo docker compose up -d
sudo docker compose --profile probe up -d --build
```

Give PluginsCraft write access:

```
sudo chown -R 33:33 /volume1/docker/netcraft/pluginscraft/data
```

Allow TCP 8088 in DSM's firewall. DSM uses 5000 and 5001, so 8088 is usually
free.

## 7. Other NAS and Docker hosts

TrueNAS, Unraid, OpenMediaVault and a normal Linux host use the same
`compose.yaml`:

- put the two folders on a pool or disk, for example `/mnt/tank/craft/`;
- set `NETCRAFT_DIR` and `PLUGINSCRAFT_DIR` to those paths;
- import the file as a custom app, or run `docker compose up -d` over SSH.

ARM NAS models also work: `php:8.3-apache` and `node:20-bookworm-slim` have
arm64 images.

## 8. The probe

The probe is a small Node server. It does the jobs a web page cannot do:
ICMP ping, traceroute, SNMP, Wake-on-LAN and a few TCP/TLS tests.

- Default address: `http://127.0.0.1:7077`.
- Default bind address: `127.0.0.1`. Set `HOST=0.0.0.0` to let other machines
  call it.
- Set the address in **Probe…** in NetCraft. It is kept in the browser.
- The probe has no password. Keep it on the LAN.

If ping fails but `/health` is true, the container cannot open a raw socket.
Check that the service has `cap_add: [NET_RAW]` and that `ping` is installed.

## 9. Ports

| Port | Use | Open to |
| --- | --- | --- |
| 8088 | NetCraft and PluginsCraft | Your LAN |
| 7077 | The probe | Your LAN only |
| 80, 443 | A reverse proxy with HTTPS | As you need |

You can change the web and probe ports in `.env`.

## 10. Backup

- **Boards:** export a board file from NetCraft. The browser keeps the live
  copy, so a server backup does not save it.
- **PluginsCraft:** back up its `data/` folder.
- **Containers:** back up `compose.yaml` and `.env`.
- **Probe:** no data.

## 11. Problems and fixes

| Problem | Likely cause | Fix |
| --- | --- | --- |
| 404 on the page | Wrong folder or URL | The URL must end in `/craft/netcraft/` |
| 403 or 500 on the scan | No PHP, or no write access to `data/` | Use the PHP image; fix the owner of `data/` |
| "Needs a sign-in" | No PluginsCraft token in this browser | Sign in to PluginsCraft on the same host |
| Scan works, map is empty | No scan yet | Run a scan in PluginsCraft, then press Refresh |
| Probe "Failed to fetch" | Wrong address, port or firewall | Use the NAS IP, not `localhost`; open 7077 on the LAN |
| Probe health is true, ping fails | No raw socket or no ping | Add `NET_RAW`; install `iputils-ping` |
| HTTPS page cannot call the probe | Mixed content | Serve the probe over HTTPS too |
| `.wasm` will not load | Wrong MIME type | Send `application/wasm` |
| Map loads but capture fails | `wiregasm.wasm` is missing | Check the file under `assets/wiregasm/` |

## 12. Security

- NetCraft is a static page. It has no login of its own.
- PluginsCraft has a token. Sign in on the same host.
- The probe has no login and can send Wake-on-LAN and SNMP. Keep it private.
- Do not put port 7077 on the internet.
- If you publish the site, add HTTPS and an access check at the reverse proxy.
- Keep the scanner and the map on one origin. This avoids CORS problems.
