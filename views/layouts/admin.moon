import Widget from require "lapis.html"

buster = require "cache_buster"
config = require("lapis.config").get!

class AdminLayout extends Widget
  content: =>
    html_5 ->
      head ->
        meta charset: "UTF-8"
        meta name: "viewport", content: "width=device-width, initial-scale=1"
        title "Napland Music Tools Administration"
        script type: "text/javascript", ->
          raw [[(function(){var theme="dark";try{var saved=localStorage.getItem("napland:theme");if(saved==="light"||saved==="system")theme=saved}catch(e){}var dark=theme==="dark"||(theme==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=dark?"dark":"light";document.documentElement.style.colorScheme=dark?"dark":"light"})()]]
        asset = if config._name == "production" then "main.min" else "main"
        link rel: "stylesheet", href: "/static/#{asset}.css?#{buster}"
      body class: "admin_shell", ->
        header class: "admin_header", ->
          a href: "/admin/home", "Napland Admin"
          a href: "/", "Music Tools"
        main class: "admin_content", ->
          @content_for "inner"
