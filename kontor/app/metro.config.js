// Metro: appen bruker den rene Drive-klienten i drive/app/src/core (ren TypeScript, ingen npm-pakker), så den mappa
// må være med i det Metro ser. Alt annet er som standard i Expo.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const kjerne = path.resolve(__dirname, '../../drive/app/src/core');
config.watchFolders = [...(config.watchFolders ?? []), kjerne];
// Filene i kjernen har ingen egne node_modules; skulle de en dag importere noe, hentes det herfra.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules'), ...(config.resolver.nodeModulesPaths ?? [])];
module.exports = config;
