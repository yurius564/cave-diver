#!/bin/sh
# Every test file on its own, six at a time: sh tests/all.sh [part of a name]
cd "$(dirname "$0")/.." || exit 1
ls tests/*"$1"*.test.js | xargs -P 6 -I{} sh -c 'node --test --test-reporter=tap {} > {}.out 2>&1; grep -E "^not ok|^  error:|^# (pass|fail) " {}.out | sed "s|^|$(basename {}): |"; rm {}.out'
