# User Form Server

This project provides a simple Node.js server that serves a web form for submitting an address and email, which are then stored in a remote PostgreSQL database. It also includes scripts to inspect the database structure, including the `obstacles` table used for site evaluation.

## Features
- Serves a web form at `http://localhost:3000/` for address and email submission
- Inserts submissions into the `users` table in the remote PostgreSQL database (`user_data`)
- Generates a random 6-digit ID for each new entry
- Includes a tester script to list all tables and columns in the database
- Provides an obstacle table inspector to check the schema of `app_data.public.obstacles`

## Prerequisites
- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- Access to the remote PostgreSQL database

## Setup Instructions

1. **Clone the repository:**
   ```sh
   git clone <your-repo-url>
   cd <your-repo-directory>
   ```

2. **Install dependencies:**
   ```sh
   npm install
   ```

3. **Create .env file:**
   - Copy the `.env.example` file to `.env` and update the relevant variables

5. **Start the server:**
   ```sh
   npm start
   ```
   - The form will be available at [http://localhost:3000/](http://localhost:3000/)

6. **(Optional) Test the database structure:**
   ```sh
   npm run testdb
   ```
   - This will print all tables and their columns in the `user_data` database.

7. **(Optional) View the obstacles table layout:**
   ```sh
   npm run inspect-obstacles
   ```
   - Runs `node obstacle_schema.js` to print the column names and a few
     sample rows from `app_data.public.obstacles`.

## Project Structure

| File            | Purpose                                      |
|-----------------|----------------------------------------------|
| form_server.js     | Main server (serves form and handles submits) |
| db_tester.js       | Lists all tables and columns in the database |
| obstacle_schema.js | Prints the schema of the obstacles table      |
| obstacle_layout.js | Shows column info and sample rows from the obstacles table |
| obstacle_cli.js    | Geocodes an address and counts nearby obstacles |
| package.json       | Lists dependencies and npm scripts            |
| README.md          | Project documentation and instructions        |

## Example Commands

```sh
# Install dependencies
npm install

# Start the form server
npm start

# (Optional) Test the database structure
npm run testdb

# Inspect the obstacles table
npm run inspect-obstacles
```

To geocode an address and count nearby obstacles from the terminal, run:

```sh
node obstacle_cli.js "1600 Pennsylvania Ave NW, Washington, DC" --radius 2
```

If you simply want to inspect the table layout and see a few sample rows, use:

```sh
node obstacle_layout.js
```

### API Endpoints

While the form server primarily handles submissions, it also exposes two JSON endpoints:

- `GET /obstacles/count?lat=<lat>&lon=<lon>&radius_miles=<r>` – returns `{ "count": <number> }` for obstacles around the given coordinate.
- `GET /evaluate?lat=<lat>&lon=<lon>&radius_miles=<r>` – returns an evaluation object including an obstacle count.

Example request:

```sh
curl "http://localhost:8000/obstacles/count?lat=40.7128&lon=-74.0060&radius_miles=10"
```

## Notes
- The server connects to the remote PostgreSQL database using the credentials in the code. Update these if your database details change.
- The form inserts into a table named `users` in the `user_data` database. Make sure this table exists with at least `id`, `address`, and `email` columns.
- The database tester script (`db_tester.js`) is for inspection only and does not modify your data.

---

**For any issues or questions, please open an issue or contact the maintainer.** 
