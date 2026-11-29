#!/usr/bin/env bash
# LiteLLM 게이트웨이 (OpenAI 호환 /v1/chat/completions). 기본 127.0.0.1:19060
#   npm run litellm          처음 실행하면 services/litellm/.venv 를 만들고 LiteLLM 을 설치한다 (몇 분 걸린다)
# 주의: LiteLLM 의 기본 포트는 4000 이다. 반드시 --port 를 지정한다.
set -euo pipefail
cd "$(dirname "$0")"
PORT="${LITELLM_PORT:-19060}"
PY="${PYTHON:-python3}"

if [ ! -x .venv/bin/litellm ]; then
  "$PY" -m venv .venv
  .venv/bin/pip install -q --upgrade pip
  .venv/bin/pip install -q 'litellm[proxy]'
fi
# 키는 저장소 루트의 .env.local 에서만 읽는다
if [ -f ../../.env.local ]; then
  set -a
  . ../../.env.local
  set +a
fi
if [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  : # 키가 없어도 기본 모델(hr-onboarding)은 로컬 브리지(npm run claude-local)로 동작한다
  echo "알림: ANTHROPIC_API_KEY 가 없습니다. hr-onboarding-api 는 쓸 수 없고, 기본 모델은 로컬 브리지(:19065)를 씁니다." >&2
fi
exec .venv/bin/litellm --config config.yaml --host 127.0.0.1 --port "$PORT" "$@"
