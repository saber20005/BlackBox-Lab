FROM python:3.12-slim-bookworm
WORKDIR /lab
COPY target.py labctl.py linux_lab.py /lab/
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOME=/tmp
USER 10001:10001
