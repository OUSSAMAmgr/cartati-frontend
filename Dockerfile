# syntax=docker/dockerfile:1
# Image d'une application du workspace : build Angular (node) puis Nginx qui sert le SPA et relaie /api.
#   docker build --build-arg APP=acquirer-web -t cartati/acquirer-web .   (ou APP=cardholder-app, port 8100 ; APP=switch-console, port 4300)
#   docker run -p 4200:8080 -e GATEWAY_URL=http://host.docker.internal:8080 cartati/acquirer-web
# APP : projet « application » d'angular.json (scripts/apps.sh). GATEWAY_URL : Nginx du socle (gateway).
# acquirer-web : SHOP_MERCHANT_KEY (clé publiable pk_ du commerçant de la boutique) et SHOP_NAME, lus au démarrage.
# switch-console : JAEGER_URL (interface Jaeger vue du navigateur, défaut http://localhost:16686), lue au démarrage.

FROM node:20-alpine AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY angular.json tsconfig.json ./
COPY projects ./projects
ARG APP
RUN test -n "$APP" || (echo "--build-arg APP=<application> est obligatoire" >&2; exit 1)
RUN npx ng build "$APP" --configuration production --output-path "/out/$APP" \
 && mkdir -p /site && cp -r "/out/$APP/browser/." /site/

FROM nginx:1.27-alpine
# Port non privilégié, processus non root (utilisateur nginx de l'image)
ENV GATEWAY_URL=http://host.docker.internal:8080 \
    NGINX_PORT=8080
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --chmod=755 nginx/40-shop-config.sh /docker-entrypoint.d/40-shop-config.sh
COPY --chmod=755 nginx/41-console-config.sh /docker-entrypoint.d/41-console-config.sh
COPY --from=build /site /usr/share/nginx/html
RUN rm -f /etc/nginx/conf.d/default.conf && sed -i "/^user /d" /etc/nginx/nginx.conf \
 && chown -R nginx:nginx /var/cache/nginx /etc/nginx/conf.d /usr/share/nginx/html \
 && touch /var/run/nginx.pid && chown nginx:nginx /var/run/nginx.pid
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/nginx-health || exit 1
