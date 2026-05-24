const net = require("net");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const port = process.env.PORT || 5000;
process.stdin.setEncoding("utf8");

function logMessage(message, from) {
  const logFilePath = path.join(__dirname, "chat.log");
  const timestamp = new Date().toISOString();
  const logEntry = `[${timestamp}] ${from || "Unknown"}: ${message}\n`;
  fs.appendFile(logFilePath, logEntry, (err) => {
    if (err) {
      console.error(`Error writing to log file: ${err}`);
    }
  });
}

// Standard class to call client from the server and store client information such as id and name
let Chatter = class {
  constructor(socket) {
    this.socket = socket;
    this.id = `${socket.remoteAddress}:${socket.remotePort}`;
    this.name = null;
  }
  setName(name) {
    this.name = name;
  }
};

let clientList = [];

function acceptServerCommand(command) {
  logMessage(`Command received: /${command}`, "System");
  switch (command) {
    case "":
      throw new Error("Command cannot be empty");
      break;
    case "help":
      console.log(
        "Available commands:\n" +
          "/help - Show this help message\n" +
          "/list - List all chatters in the chat room\n" +
          "/exit - Exit the chat\n" +
          "/kick <name> - Kick a user from the chat\n",
      );
      break;
    case "exit":
      server.close();
      process.exit();
    case command.match(/^kick\s+\w+/)?.input:
      let kickedName = command.split(" ")[1];
      let kickedClient = clientList.find((c) => c.name === kickedName);
      if (kickedClient) {
        clientList = clientList.filter((c) => c !== kickedClient);
        logMessage(`${kickedName} has been kicked from the chat.`, "System");
        broadcastMessage(
          `${kickedName} has been kicked from the chat.\n`,
          null,
        );
        kickedClient.socket.end();
        logMessage(`${kickedName} has been kicked from the chat.`, "System");
      } else {
        console.log(`No client found with the name: ${kickedName}`);
      }
      break;
    default:
      console.log(`Unknown command: /${command}`);
  }
}

function acceptClientCommand(command, client) {
  switch (command) {
    case "":
      throw new Error("Command cannot be empty");
      break;
    case "help":
      client.write(
        "Available commands:\n" +
          "/help - Show this help message\n" +
          "/list - List all chatters in the chat room\n" +
          "/exit - Exit the chat\n" +
          "/name <new_name> - Change your display name\n" +
          "/kick <name> - Kick a user from the chat\n",
      );
      break;
    case "exit":
      client.write("Goodbye!\n");
      client.end();
      break;
    case "list":
      let clientNames = clientList.map((c) => c.name).join(", ");
      client.write(`Current chatters: ${clientNames}\n`);
      break;
    case command.match(/^name\s+\w+/)?.input:
      let newName = command.split(" ")[1];
      let sender = clientList.find((c) => c.socket === client);
      if (sender) {
        let oldName = sender.name;
        sender.setName(newName);
        logMessage(`${oldName} changed name to ${newName}`, "System");
        broadcastMessage(`${oldName} changed name to ${newName}\n`, client);
      }
      break;
    default:
      client.write(`Unknown command: /${command}\n`);
  }
}

function broadcastMessage(message, sender) {
  clientList.forEach((client) => {
    if (client.socket !== sender) {
      client.socket.write(message);
    }
  });
}

// Initialize the server
const server = net
  .createServer((client) => {
    // Assign a unique ID to the client and send a welcome message
    let clientId = `${client.remoteAddress}:${client.remotePort}`;
    client.write(`Welcome to the chat server!\n`);
    // Check if the chat room is empty, send a list of other clients in the chat room if there are any.
    if (clientList.length > 0) {
      client.write(
        `Other Chatters in here with you: ${clientList
          .map((c) => c.name)
          .join(", ")}\n`,
      );
    } else {
      client.write(
        "You are alone in the chat. Maybe invite someone to join.\n",
      );
    }
    // Add the new client to the client list and broadcast a message to all other chatters that a new chatter has joined the chat
    clientList.push(new Chatter(client));
    clientList[clientList.length - 1].setName(`Guest${clientList.length}`);
    logMessage(
      `${clientList[clientList.length - 1].name} has joined the chat.`,
      "System",
    );
    broadcastMessage(
      `${clientList[clientList.length - 1].name} has joined the chat.\n`,
      client,
    );
  })
  .listen(port, () => {
    console.log(`Server listening on port:${port}`);
    logMessage(`Server started on port:${port}`, "System");
  });

// Handle incoming message from the client and broadcast it to all other clients
server.on("connection", (client) => {
  client.setEncoding("utf8");
  client.on("data", (data) => {
    let sender = clientList.find((c) => c.socket === client);
    if (sender) {
      let message = `${sender.name}: ${data}`;
      if (data.startsWith("/")) {
        let command = data.slice(1).trim();
        try {
          logMessage(
            `${sender.name} [${sender.id}] Command received: /${command}`,
            "System",
          );
          acceptClientCommand(command, client);
        } catch (err) {
          client.write(`Error: ${err.message}\n`);
        }
      } else {
        logMessage(data, sender.name);
        broadcastMessage(message, client);
      }
    }
  });
  client.on("close", () => {
    let sender = clientList.find((c) => c.socket === client);
    if (sender) {
      clientList = clientList.filter((c) => c.socket !== client);
      logMessage(`${sender.name} has left the chat.`, "System");
      broadcastMessage(`${sender.name} has left the chat.\n`, client);
    }
  });
});

server.on("close", () => {
  console.log("Server closed");
  logMessage("Server closed", "System");
});

server.on("error", (err) => {
  console.error(`Server error: ${err}`);
  logMessage(`Server error: ${err}`, "System");
});

// allows the server to chat and pass commands
process.stdin.on("data", (data) => {
  if (data.trim() === "exit") {
    server.close();
    process.exit();
  } else {
    logMessage(data, "System");
    broadcastMessage(`Server: ${data}`, null);
  }
});

process.stdin.on("data", (data) => {
  if (data.startsWith("/")) {
    let command = data.slice(1).trim();
    try {
      logMessage(`Server Command received: /${command}`, "System");
      acceptServerCommand(command, null);
    } catch (err) {
      console.error(`Error: ${err.message}`);
    }
  } else {
    logMessage(data, "System");
    broadcastMessage(`Server: ${data}`, null);
  }
});
