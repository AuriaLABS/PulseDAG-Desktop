#!/usr/bin/env bash
# Disposable GitHub runner only; no application or node/miner is started.
set -euo pipefail

stable="$1"
testnet="$2"
stable_name="$(dpkg-deb -f "$stable" Package)"
testnet_name="$(dpkg-deb -f "$testnet" Package)"
test "$stable_name" != "$testnet_name"
test "$(dpkg-deb -f "$stable" Version)" = 0.1.0
test "$(dpkg-deb -f "$testnet" Version)" = 0.1.0-testnet.1

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
dpkg-deb -x "$stable" "$tmp/stable"
dpkg-deb -x "$testnet" "$tmp/testnet"
test -x "$tmp/stable/usr/bin/pulsedag-desktop"
test -x "$tmp/testnet/usr/bin/pulsedag-desktop-testnet"
for channel in stable testnet; do
  (cd "$tmp/$channel"; find . \( -type f -o -type l \) -print | LC_ALL=C sort) > "$tmp/$channel.paths"
done
LC_ALL=C comm -12 "$tmp/stable.paths" "$tmp/testnet.paths" > "$tmp/shared.paths"
if test -s "$tmp/shared.paths"; then
  echo 'Stable/testnet package payload collision:'
  cat "$tmp/shared.paths"
  exit 1
fi

assert_installed() {
  test "$(dpkg-query -W -f='${db:Status-Status}' "$1")" = installed
}
sudo apt-get install -y -- "$stable"
assert_installed "$stable_name"
stable_hash="$(sha256sum /usr/bin/pulsedag-desktop)"
sudo apt-get install -y -- "$testnet"
assert_installed "$stable_name"
assert_installed "$testnet_name"
test -x /usr/bin/pulsedag-desktop-testnet
test "$(sha256sum /usr/bin/pulsedag-desktop)" = "$stable_hash"
cmp "$tmp/testnet/usr/bin/pulsedag-desktop-testnet" /usr/bin/pulsedag-desktop-testnet

# Exercise same-version reinstall; this is not a newer-version upgrade test.
sudo apt-get install -y --reinstall -- "$testnet"
assert_installed "$testnet_name"
test "$(sha256sum /usr/bin/pulsedag-desktop)" = "$stable_hash"
sudo dpkg --purge "$testnet_name"
test ! -e /usr/bin/pulsedag-desktop-testnet
assert_installed "$stable_name"
test "$(sha256sum /usr/bin/pulsedag-desktop)" = "$stable_hash"
sudo dpkg --purge "$stable_name"
test ! -e /usr/bin/pulsedag-desktop
echo 'PASS: DEB side-by-side install, reinstall, testnet removal and stable preservation; no runtime launched.'
