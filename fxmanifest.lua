fx_version 'cerulean'
lua54 'yes'
game 'gta5'

author ''
description ''
version '0.1'


shared_script '@ox_lib/init.lua'

ui_page 'nui/index.html'

files {
	'nui/index.html',
	'nui/style.css',
	'nui/vendor/*.js',
	'nui/src/*.js',
	'nui/src/components/*.js',
}

client_scripts {
	'config.lua',
	'client/main.lua',
}

server_scripts {
	'server/config.lua',
	'server/main.lua',
}
