// The desktop app's AppImage and Flatpak bundle, from X-App's preset.

import { electron_builder_config } from "@x-tech-laboratories/x-app/config/electron_builder";

export default electron_builder_config({
  id: "x-dev",
  name: "X-Dev",
  app_id: "com.xtechlaboratories.xdev",
  comment: "Features and bug fixes taken through stages",
  categories: ["Development"],
  link_scheme: "x-dev",
});
