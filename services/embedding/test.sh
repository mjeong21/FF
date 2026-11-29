#!/usr/bin/env bash
# 스모크 테스트: 한 · 영 문장을 임베딩해 차원(1024)과 코사인 유사도를 출력한다
set -euo pipefail
URL="${URL:-http://127.0.0.1:${PORT:-19050}}"
curl -sf "$URL/v1/embeddings" -H 'Content-Type: application/json' \
  -d '{"model":"bge-m3","input":["오늘 날씨가 좋다","The weather is nice today"]}' |
  python3 -c '
import json,sys,math
d=json.load(sys.stdin)["data"]; a,b=d[0]["embedding"],d[1]["embedding"]
cos=sum(x*y for x,y in zip(a,b))/(math.sqrt(sum(x*x for x in a))*math.sqrt(sum(y*y for y in b)))
print(f"dim={len(a)} cosine={cos:.4f}")'
