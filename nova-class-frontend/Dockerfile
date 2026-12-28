# Step 1: build the website. Step 2: keep only the finished pages and a small web server (about 20 MB).
FROM node:24-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund
COPY . .
# The address of the API is written into the pages here. Without it, the one in .env is used.
ARG VITE_API_ORIGIN
RUN if [ -z "$VITE_API_ORIGIN" ]; then unset VITE_API_ORIGIN; fi; npm run build

FROM nginx:stable-alpine-slim
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
