# Frontend – served by nginx
FROM nginx:alpine

# Copy static game files
COPY index.html style.css game.js /usr/share/nginx/html/

# Minimal nginx config: serve static files on port 80
RUN printf 'server {\n\
    listen 80;\n\
    root /usr/share/nginx/html;\n\
    index index.html;\n\
    location / {\n\
        try_files $uri $uri/ /index.html;\n\
    }\n\
}\n' > /etc/nginx/conf.d/default.conf

EXPOSE 80
