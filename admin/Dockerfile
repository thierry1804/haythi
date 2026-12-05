# syntax=docker/dockerfile:1
# L'éditeur importe les composants du site (../src), absents de ce contexte :
# le build se fait sur le poste de déploiement (scripts/deploy-vps.sh).
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dist /usr/share/nginx/html
EXPOSE 8080
