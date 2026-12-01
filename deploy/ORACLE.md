# Moovin on Oracle Cloud's free server

Oracle's Always Free tier includes an ARM ("Ampere A1") server. Since August 2026 the free allowance is 2 cores and
12 GB of memory in total, which is enough for Moovin (3D building still runs on the PC with the graphics card).

## 1. Make the account (you)

1. Go to <https://cloud.oracle.com/free> and sign up. Oracle asks for a card to check you're real; Always Free
   servers aren't charged.
2. **Home region:** pick **India South (Hyderabad)** or **India West (Mumbai)**. It can't be changed later.

## 2. Make the server (you)

In the Oracle console: **Compute → Instances → Create instance**.

1. **Name:** `moovin`.
2. **Image:** Change image → **Canonical Ubuntu 24.04** (not "Minimal").
3. **Shape:** Change shape → **Ampere** → `VM.Standard.A1.Flex`, **2 OCPUs, 12 GB memory**.
   If it says "Out of capacity", try another Availability Domain, or try again later (free ARM servers in India
   are popular).
4. **Networking:** keep "Create new virtual cloud network" and **Assign a public IPv4 address**.
5. **Add SSH keys:** choose **Paste public keys** and paste the one line from `~/.ssh/dwaar_ed25519.pub` on this PC
   (it starts with `ssh-ed25519`).
6. **Boot volume:** 50 GB (free up to 200 GB in total).
7. **Create**, wait until it says Running, and copy the **Public IP address**.

## 3. Open the web ports (you)

The server's own firewall is opened by the setup script, but Oracle also has a network firewall:

1. On the instance page, click the **subnet** → **Security Lists** → the default security list → **Add Ingress Rules**.
2. Add two rules: Source CIDR `0.0.0.0/0`, IP protocol TCP, destination port `80`; and the same for `443`.

## 4. Put Moovin on it (Claude, or you)

```
npm.cmd run deploy -- --host <public-ip> --user ubuntu --setup --admin <your 10-digit mobile>
```

The first run takes about 10 minutes. It prints the invite link (`https://<ip-with-dashes>.sslip.io/?key=…`).
Later updates: `npm.cmd run deploy -- --host <public-ip> --user ubuntu`.

## Good to know

- The site is invite-only (login codes are still shown on screen until real SMS is set up).
- It starts with Bengaluru areas only: no sample homes, no sample people.
- Oracle may reclaim Always Free servers that sit nearly idle for a long time; a site with visitors is fine.
