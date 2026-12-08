#!/usr/bin/env bash
# WarungForge — jalankan Kestra standalone (lokal, tanpa Docker, tanpa API key).
# Dipakai: bash kestra/setup-kestra.sh [start|stop|status]
# Default: JAVA_HOME = JDK 21 lokal di ../../tools (relatif ke repo), KESTRA_HOME
# = kestra/.kestra-home (di-ignore git). Override lewat env: JAVA_HOME,
# KESTRA_BIN, KESTRA_HOME, KESTRA_PORT, JAVA_OPTS.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TOOLS_DIR="$(cd "$REPO_ROOT/.." && pwd)/tools"

export JAVA_HOME="${JAVA_HOME:-$TOOLS_DIR/jdk-25.0.5.1+2}"
export PATH="$JAVA_HOME/bin:$PATH"
KESTRA_BIN="${KESTRA_BIN:-$TOOLS_DIR/kestra-2.1.0}"
export KESTRA_HOME="${KESTRA_HOME:-$SCRIPT_DIR/.kestra-home}"
KESTRA_PORT="${KESTRA_PORT:-8080}"
LOG_FILE="$KESTRA_HOME/kestra.log"
PID_FILE="$KESTRA_HOME/kestra.pid"
# RAM VM ketat (~8 GB, berbagi dengan Ollama + agen lain): heap kecil.
export JAVA_OPTS="${JAVA_OPTS:--Xmx768m -Xms256m -XX:+UseG1GC -Djava.net.preferIPv4Stack=true -Dhttp.nonProxyHosts=localhost|127.0.0.1}"
# Egress proxy VM ini (wajib untuk unduhan Maven saat install plugin Kestra):
# JVM tidak membaca env http_proxy/https_proxy — terjemahkan ke system
# properties. Kredensial TIDAK pernah dicetak / ditulis ke file.
if [ -n "${https_proxy:-}" ]; then
  _p="${https_proxy#*://}"; _p="${_p%%/*}"
  if [[ "$_p" == *"@"* ]]; then
    _auth="${_p%@*}"; _hp="${_p##*@}"
    _pu="${_auth%%:*}"; _pp="${_auth#*:}"
    JAVA_OPTS="$JAVA_OPTS -Dhttps.proxyUser=$_pu -Dhttps.proxyPassword=$_pp -Dhttp.proxyUser=$_pu -Dhttp.proxyPassword=$_pp"
  else
    _hp="$_p"
  fi
  _ph="${_hp%%:*}"; _pt="${_hp##*:}"
  JAVA_OPTS="$JAVA_OPTS -Dhttps.proxyHost=$_ph -Dhttps.proxyPort=$_pt -Dhttp.proxyHost=$_ph -Dhttp.proxyPort=$_pt"
  unset _p _auth _hp _pu _pp _ph _pt
fi
export JAVA_OPTS
# Konfigurasi Kestra (H2 embedded + storage lokal) — lihat kestra/application.yml.
export MICRONAUT_CONFIG_FILES="${MICRONAUT_CONFIG_FILES:-$SCRIPT_DIR/application.yml}"

mkdir -p "$KESTRA_HOME"

cmd="${1:-start}"
case "$cmd" in
  start)
    if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
      echo "Kestra sudah jalan (PID $(cat "$PID_FILE"))."
    else
      echo "JAVA_HOME=$JAVA_HOME"
      "$JAVA_HOME/bin/java" -version 2>&1 | head -3
      echo "Memulai Kestra standalone (log: $LOG_FILE)..."
      cd "$KESTRA_HOME"
      # Kestra 2.1.0 dikompilasi dengan Java 25 (class file 69.0) — JDK 21
      # GAGAL dengan UnsupportedClassVersionError. Pakai launcher bawaan
      # (ia menambahkan --sun-misc-unsafe-memory-access=allow, valid di JDK 25).
      # setsid: server jadi session leader sendiri — matinya sesi exec yang
      # menjalankan skrip ini TIDAK ikut membunuh server.
      setsid nohup "$KESTRA_BIN" server standalone > "$LOG_FILE" 2>&1 < /dev/null &
      echo $! > "$PID_FILE"
    fi
    echo "Menunggu UI di http://127.0.0.1:$KESTRA_PORT ..."
    for i in $(seq 1 90); do
      # /api/v1/* butuh basic-auth (lihat application.yml); / redirect 307 ke /ui/.
      code="$(curl -s -L -m 3 -o /dev/null -w "%{http_code}" "http://127.0.0.1:$KESTRA_PORT/" || echo 000)"
      if [ "$code" = "200" ]; then
        echo "KESTRA OK — UI: http://127.0.0.1:$KESTRA_PORT (cek sehat setelah ${i}x5 dtk)"
        curl -s -m 5 -u 'admin@kestra.io:Kestra123' "http://127.0.0.1:$KESTRA_PORT/api/v1/main/flows" | head -c 200; echo
        exit 0
      fi
      sleep 5
    done
    echo "KESTRA BELUM RESPON setelah ~450 dtk — lihat $LOG_FILE (20 baris terakhir):"
    tail -20 "$LOG_FILE"
    exit 1
    ;;
  stop)
    if [ -f "$PID_FILE" ]; then
      kill "$(cat "$PID_FILE")" 2>/dev/null || true
      rm -f "$PID_FILE"
      echo "Kestra dihentikan."
    else
      echo "Tidak ada PID file — Kestra mungkin tidak jalan dari skrip ini."
    fi
    ;;
  status)
    if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
      echo "Kestra jalan (PID $(cat "$PID_FILE"))."
      code="$(curl -s -L -m 5 -o /dev/null -w "%{http_code}" "http://127.0.0.1:$KESTRA_PORT/" || echo 000)"
      if [ "$code" = "200" ]; then echo "API :$KESTRA_PORT merespons OK (UI $code)"; else echo "API :$KESTRA_PORT TIDAK merespons (UI $code)"; fi
    else
      echo "Kestra tidak jalan."
    fi
    ;;
  *)
    echo "Pakai: $0 [start|stop|status]"
    exit 2
    ;;
esac
