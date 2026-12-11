FROM node:20-bookworm-slim

# ping and traceroute need CAP_NET_RAW; the compose file adds it.
RUN apt-get update \
 && apt-get install -y --no-install-recommends iputils-ping traceroute snmp \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY probe/ /app/

ENV HOST=0.0.0.0
ENV PORT=7077
EXPOSE 7077

CMD ["node", "/app/probe.mjs"]
