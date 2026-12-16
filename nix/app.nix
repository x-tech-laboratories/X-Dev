# X-Dev as X-App's Nix lib builds it; the flake and shell.nix both read it.
{
  name = "x-dev";
  display_name = "X-Dev";
  env_prefix = "X_DEV";
  src = ../.;
  description = "Features and bug fixes taken through stages, one AI coding agent run per stage";
  module_description = "a web app that takes features and bug fixes through stages and that its devices sync with";
  desktop_comment = "Features and bug fixes taken through stages";
  desktop_categories = [ "Development" ];
  port = 7760;
  # The daemon's libp2p sync port, TCP and UDP, which the module's syncPort defaults to and openFirewall opens.
  sync_port = 23934;
  database_file = "dev.db";
  sync_example = "https://dev.example.org/api/";
  link_scheme = "x-dev";
  # The daemon shows notifications with notify-send and opens a clicked one with xdg-open.
  desktop_path = pkgs: [ pkgs.libnotify pkgs.xdg-utils ];
  # The server keeps its stage files in its own state directory, as it did before it ran on X-App.
  server_config = state_directory: { stages_folder = "${state_directory}/stages"; };
}
