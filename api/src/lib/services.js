"use strict";

const { DefaultAzureCredential } = require("@azure/identity");
const { TableClient } = require("@azure/data-tables");
const { EmailClient } = require("@azure/communication-email");

// Managed Identity der Function App – keine Schlüssel oder Verbindungszeichenfolgen.
const credential = new DefaultAzureCredential();

const tableClients = new Map();
function table(name) {
  if (!tableClients.has(name)) {
    tableClients.set(name, new TableClient(process.env.TABLE_ENDPOINT, name, credential));
  }
  return tableClients.get(name);
}

let emailClient;
function email() {
  if (!emailClient) emailClient = new EmailClient(process.env.ACS_ENDPOINT, credential);
  return emailClient;
}

/** Speichert einen Eintrag; RowKey sortiert die neusten Einträge zuoberst. */
async function saveEntry(tableName, partitionKey, data) {
  const now = new Date();
  const rowKey = `${String(8640000000000000 - now.getTime()).padStart(16, "0")}-${Math.random().toString(36).slice(2, 8)}`;
  const entity = { partitionKey, rowKey, eingegangen: now.toISOString(), status: "neu" };
  for (const [k, v] of Object.entries(data)) {
    entity[k] = Array.isArray(v) ? v.join(", ") : typeof v === "boolean" ? v : String(v ?? "");
  }
  await table(tableName).createEntity(entity);
  return rowKey;
}

/** Übergibt eine E-Mail an Azure Communication Services (wartet nur auf Annahme). */
async function sendMail({ to, subject, html, text, replyTo }) {
  const message = {
    senderAddress: process.env.MAIL_SENDER,
    content: { subject, html, plainText: text },
    recipients: { to: (Array.isArray(to) ? to : [to]).map((address) => ({ address })) },
  };
  if (replyTo) message.replyTo = [{ address: replyTo }];
  const poller = await email().beginSend(message);
  return poller.getOperationState().id;
}

module.exports = { saveEntry, sendMail };
