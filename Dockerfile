FROM node:24-alpine
WORKDIR /app
COPY public/ public/
COPY rooms.js server.js ./
USER node
ENV PORT=8787
EXPOSE 8787
CMD ["node","server.js"]
