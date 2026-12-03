export const isValidDiscordClientId = (clientId: string) => /^\d{17,20}$/.test(clientId);
