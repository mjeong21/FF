#!/usr/bin/env bash
# BGE-M3 임베딩 서버 (llama.cpp, OpenAI 호환 /v1/embeddings). 기본 127.0.0.1:19050
#   npm run embed            HOST · PORT · CTX · MODEL 환경 변수로 바꿀 수 있고, 추가 인자는 llama-server 에 그대로 넘어간다
# 필요한 것: Homebrew llama.cpp (brew install llama.cpp), 모델 파일 models/bge-m3-Q8_0.gguf (약 605MB, git 제외)
set -euo pipefail
cd "$(dirname "$0")"

MODEL="${MODEL:-models/bge-m3-Q8_0.gguf}"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-19050}"
CTX="${CTX:-8192}" # BGE-M3 최대 입력 길이

if ! command -v llama-server >/dev/null; then
  echo "llama-server 가 없습니다. brew install llama.cpp 로 설치하세요." >&2
  exit 1
fi
if [ ! -f "$MODEL" ]; then
  cat >&2 <<MSG
모델 파일이 없습니다: services/embedding/$MODEL
  이미 받아 둔 파일이 있으면:  ln -s /경로/bge-m3-Q8_0.gguf services/embedding/models/
  새로 받으려면:              pip install -U huggingface_hub && hf download gpustack/bge-m3-GGUF bge-m3-Q8_0.gguf --local-dir services/embedding/models
MSG
  exit 1
fi

# --pooling cls: BGE-M3 는 CLS 풀링이다. 바꾸면 색인해 둔 벡터와 맞지 않는다.
# -c/-b/-ub 를 같게: 임베딩 모델은 입력 하나가 한 ubatch 에 들어가야 해서 -ub 가 작으면 긴 문단이 실패한다.
exec llama-server \
  -m "$MODEL" \
  --embedding \
  --pooling cls \
  -c "$CTX" -b "$CTX" -ub "$CTX" \
  -ngl 99 \
  --alias bge-m3 \
  --host "$HOST" --port "$PORT" \
  "$@"
