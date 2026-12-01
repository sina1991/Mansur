# Mansur Pilot v0.1.0

First runnable pilot release for demonstrating crane mission workflows.

## Install on Ubuntu or Debian

```bash
curl -fsSL https://raw.githubusercontent.com/sina1991/Mansur/main/install.sh | sudo bash
```

The installer prepares Python, Git, system utilities, the regional offline basemap, and an enabled `mansur.service`. The default dashboard URL is `http://SERVER_IP:45678/`.

## First account

The installer does not seed demo accounts. The first account registered in a fresh database receives the administrator role. Later public registrations receive the operator role. Signup requires exactly ten digits starting with `9`, for example `9151504623`; the application stores the normalized Iranian number. SMS confirmation is not used and the pilot accepts passwords with four or more characters.

## Included

- Persian and English dashboard with mission creation, assignment, execution stages, return-to-garage completion, reports, and role-scoped access.
- Local Razavi Khorasan basemap assets and map-based mission destination selection.
- systemd installation and `./mansur update` for fast-forward updates followed by service restart.
- SQLite schema initialization serialized during concurrent first requests.

## Pilot limitations

The default one-line install exposes the dashboard on all interfaces over plain HTTP to simplify an internal demonstration. Limit access to a trusted network and use TLS and stronger authentication before operational use.
