# The X-Dev server's options under their older names, which now set X-App's services.x-dev.
{ lib, ... }:

{
  imports = [
    (lib.mkRenamedOptionModule [ "services" "x-dev" "passwordHashFile" ] [ "services" "x-dev" "adminsFile" ])
  ];
}
