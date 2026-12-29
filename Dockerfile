# Runs the finished build; deploy.sh makes it and copies it next to this file.
FROM node:22-slim
WORKDIR /app
COPY . .
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=8787
USER node
CMD ["node", "server.js"]
