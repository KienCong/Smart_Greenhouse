FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY *.html /usr/share/nginx/html/
COPY css/ /usr/share/nginx/html/css/
COPY js/ /usr/share/nginx/html/js/
RUN sed -i '1iwindow.SMART_GREENHOUSE_SAME_ORIGIN_API = true;' /usr/share/nginx/html/js/common.js
EXPOSE 80
