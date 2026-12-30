#!/bin/sh
# Network-level SSRF guard for the container.
#
# yt-dlp (and ffmpeg) follow HTTP redirects internally, so the Node server's
# URL checks alone cannot stop a public URL that redirects to a private
# address (e.g. http://169.254.169.254/ cloud metadata). These egress rules
# drop outbound traffic to private/reserved ranges regardless of DNS or
# redirects. Requires: docker run --cap-add=NET_ADMIN
set -u

apply_rules() {
  command -v iptables >/dev/null 2>&1 || return 1
  iptables -C OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT 2>/dev/null \
    || iptables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT || return 1
  # Docker embedded DNS (127.0.0.11:53) must stay reachable or resolution breaks.
  iptables -A OUTPUT -d 127.0.0.11 -p udp --dport 53 -j ACCEPT || return 1
  iptables -A OUTPUT -d 127.0.0.11 -p tcp --dport 53 -j ACCEPT || return 1
  for net in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 \
             172.16.0.0/12 192.0.0.0/29 192.0.2.0/24 192.168.0.0/16 \
             198.18.0.0/15 198.51.100.0/24 203.0.113.0/24 224.0.0.0/4; do
    iptables -A OUTPUT -d "$net" -j DROP || return 1
  done
  if command -v ip6tables >/dev/null 2>&1; then
    ip6tables -A OUTPUT -d fc00::/7 -j DROP || true
    ip6tables -A OUTPUT -d fe80::/10 -j DROP || true
    ip6tables -A OUTPUT -d ::1/128 -j DROP || true
  fi
  return 0
}

if apply_rules; then
  echo "mediarulez: egress SSRF rules applied (private ranges blocked)"
else
  echo "WARN: could not apply egress SSRF rules (missing NET_ADMIN?). Run with --cap-add=NET_ADMIN." >&2
fi

exec "$@"
