# PinOne Config Tool

### About

Built on Angular-Electron, the PinOne config tool allows serial communication to any PinOne device sold by Cleveland Software Design, or built with the same firmware.
S
upload the firmware manually using the following command: avrdude.exe -C avrdude.conf -v -patmega32u4 -cavr109 -P COM5 -b57600 -D -Uflash:w:PinOne.ino.hex:i