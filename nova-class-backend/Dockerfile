# The NovaClass API server with every program it calls: Node, Java, C/C++, Python and the PDF tools.
FROM node:24-trixie-slim

# openjdk: Java Run and step-by-step. gcc, g++, lldb: C and C++. python3: Python step-by-step.
# poppler: turns PDF pages into pictures. tini and procps: start, stop and clean up processes.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    openjdk-21-jdk-headless gcc g++ libc6-dev lldb python3 poppler-utils poppler-data procps tini \
  && rm -rf /var/lib/apt/lists/*

# Students' programs run as this user, which may not read the server's settings or files (see docker-entrypoint.sh).
# An unusual number on purpose: a host counts a user's processes over all its containers, also those of other people.
RUN useradd --system --uid 48213 --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin student

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY . .
RUN install -d -o node -g node -m 700 uploads && install -d -o student -g student -m 755 /run/code-runner

ENV NODE_ENV=production PORT=5002 LANG=C.UTF-8 PDFTOPPM_PATH=/usr/bin/pdftoppm
EXPOSE 5002
ENTRYPOINT ["tini", "--", "sh", "/app/docker-entrypoint.sh"]
CMD ["node", "server.js"]
