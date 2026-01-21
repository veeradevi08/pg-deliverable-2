# Use official Node.js 20 slim image (good balance of size & compatibility)
FROM node:20-slim

# Set working directory inside container
WORKDIR /app

# Copy package files first (better caching)
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy the rest of the application code
COPY . .

# Build TypeScript to JavaScript
RUN npm run build

# Expose port (we map 8000 in docker-compose)
EXPOSE 8000

# Start the production server
CMD ["npm", "start"]