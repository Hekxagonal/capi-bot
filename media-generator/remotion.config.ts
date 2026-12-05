import { Config } from '@remotion/cli/config';

Config.setEntryPoint('privado/videos/index.ts');
Config.setPublicDir('privado/publico');
Config.setVideoImageFormat('png');
Config.setCrf(16);
