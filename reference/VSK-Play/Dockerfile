FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home valley && mkdir /data && chown valley /data
COPY public ./public
COPY server.py schema.sql ./
USER valley
ENV BIND=0.0.0.0 PORT=8080 VSK_DB=/data/valley.db
VOLUME ["/data"]
EXPOSE 8080
CMD ["python","server.py"]
