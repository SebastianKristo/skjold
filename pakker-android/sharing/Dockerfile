FROM python:3.14-slim
WORKDIR /srv
COPY dist/pakker ./dist/pakker
COPY sharing/server.py sharing/cloud_store.py ./sharing/
RUN mkdir -p /data && chown 10001:10001 /data
USER 10001:10001
VOLUME /data
EXPOSE 8080
CMD ["python","-B","sharing/server.py"]
