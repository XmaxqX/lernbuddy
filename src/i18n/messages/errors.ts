import { defineMessages } from "../define";

export const errors = defineMessages({
  de: {
    title: "Da ist etwas schiefgegangen",
    body: "Deine Daten sind gespeichert. Lade die Seite neu, und wenn es wieder passiert, versuche es in ein paar Minuten nochmal.",
    notFoundTitle: "Diese Seite gibt es nicht",
    notFoundBody: "Vielleicht wurde sie gelöscht oder der Link ist unvollständig.",
    goHome: "Zu Heute",
    offlineTitle: "Du bist offline",
    offlineBody: "Lernbuddy braucht eine Internetverbindung. Sobald du wieder online bist, geht es weiter.",
    unknown: "Das hat nicht geklappt. Versuche es nochmal.",
    network: "Keine Verbindung. Prüfe dein Internet und versuche es nochmal.",
    unauthorized: "Du bist nicht mehr angemeldet. Melde dich neu an.",
    invalid: "Da fehlt etwas oder ist ungültig. Prüfe deine Eingabe.",
    notFound: "Das gibt es nicht mehr.",
  },
  en: {
    title: "Something went wrong",
    body: "Your data is saved. Reload the page, and if it happens again, try once more in a few minutes.",
    notFoundTitle: "This page doesn't exist",
    notFoundBody: "It may have been deleted, or the link is incomplete.",
    goHome: "Go to Today",
    offlineTitle: "You're offline",
    offlineBody: "Lernbuddy needs an internet connection. It continues as soon as you're back online.",
    unknown: "That didn't work. Try again.",
    network: "No connection. Check your internet and try again.",
    unauthorized: "You're no longer signed in. Sign in again.",
    invalid: "Something is missing or invalid. Check your input.",
    notFound: "This no longer exists.",
  },
});
