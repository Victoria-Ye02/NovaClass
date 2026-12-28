#!/bin/sh
# Starts the two halves of the API container:
#   1. the code runner, as the user "student": it runs students' programs and is given none of the server's settings
#   2. the API server, as the user "node": it holds the passwords and keys, and asks the runner to run code
# A student's program therefore cannot read the server's settings, its memory or the uploaded files.
set -eu

# Runs something as the student, without the server's settings.
as_student() {
  env -i PATH="$PATH" LANG="$LANG" CODE_RUNNER_SOCKET="${CODE_RUNNER_SOCKET:-}" \
    setpriv --reuid=student --regid=student --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs "$@"
}

# Not every hosting company's computers keep users apart as strictly as Docker does, so look first: which settings (of the
# processes that have them), secret files and uploaded files could a student's program open? None must be listed.
found=$(as_student sh -c 'find "$@" -type f -readable 2>/dev/null; echo checked' sh \
  /proc/1/environ "/proc/$$/environ" /etc/secrets /run/secrets /app/uploads || true)

if [ "$found" = "checked" ]; then
  export CODE_RUNNER_SOCKET=/run/code-runner/runner.sock
  install -d -o student -g student -m 755 /run/code-runner

  (
    while true; do
      # nice: when the computer is busy, the API server goes first.
      # The limits stop a program from filling the disk (20 MB per file) or starting processes without end.
      as_student nice -n 19 prlimit --core=0 --fsize=20971520 --nproc=256 node services/code/worker.js || true
      # Only reached when the runner stopped, for example because a student's program killed it.
      pkill -KILL -u student || true
      sleep 1
    done
  ) &
  runner_loop=$!

  # The runner stops a program after its few seconds, but not the copies that program made of itself: they would run for
  # ever. No run takes 40 seconds, so anything older is such a copy. Only the runner itself, a child of the loop above, stays.
  (
    while sleep 10; do
      runner=$(pgrep -u student -P "$runner_loop" || true)
      pgrep -u student --older 40 | grep -vx "$runner" | xargs -r kill -KILL || true
    done
  ) &
else
  echo "Students' programs are switched off, because they could read: $found"
  unset CODE_RUNNER_SOCKET
  export NODE_ENV=production   # a public site without a code runner: services/code then runs nothing itself
fi

umask 077
export HOME=/home/node
exec setpriv --reuid=node --regid=node --init-groups --inh-caps=-all --bounding-set=-all --no-new-privs "$@"
