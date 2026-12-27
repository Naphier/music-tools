
import Widget from require "lapis.html"
import to_json from require "lapis.util"

buster = require "cache_buster"

config = require("lapis.config").get!

class Layout extends Widget
  content: =>
    html_5 ->
      head ->
        meta charset: "UTF-8"
        title "Napland Music Tools"
        script type: "text/javascript", ->
          raw [[(function(){var theme="dark";try{var saved=localStorage.getItem("napland:theme");if(saved==="light"||saved==="system")theme=saved}catch(e){}var dark=theme==="dark"||(theme==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=dark?"dark":"light";document.documentElement.style.colorScheme=dark?"dark":"light"})()]]
        if config._name == "production" or @params.prod_assets
          link rel: "stylesheet", href: "/static/main.min.css?#{buster}"
        else
          link rel: "stylesheet", href: "/static/main.css?#{buster}"

        -- link rel: "stylesheet", href: "https://fonts.googleapis.com/css?family=Raleway"
        link rel: "icon", type: "image/svg+xml", sizes: "any", href: "/static/img/napland-mark.svg"
        link rel: "manifest", href: @build_url "/static/manifest.json", scheme: config.default_scheme

        meta name: "viewport", content: "width=device-width, initial-scale=1"
        meta id: "csrf_token", name: "csrf_token", content: @csrf_token

        meta_description = "Practice sight reading right with your MIDI keyboard directly in your browser. Customizable note generation to always give you a challenge. Completely free."

        meta property: "og:description", content: meta_description
        meta name: "description", content: meta_description

        @google_analytics!
        meta name: "theme-color", content: "#101318"

      body ->
        div id: "page", ->
          div class: "page_layout", ->
            div class: "header_spacer", ->
              div class: "header", ->
                a class: "logo_link", href: "/", ->
                  span class: "wordmark", "Napland Music Tools"

        script type: "text/javascript", ->
          session_json = (to_json @initial_state!)\gsub "<", "\\u003c"
          raw "window.ST_initial_session = #{session_json}"

        @include_js "main"

  initial_state: =>
    out = { }
    if @current_user
      out.currentUser = @flow("formatter")\user @current_user

    out.googleLoginEnabled = true if config.google_login
    out.cacheBuster = buster
    out.features = config.features
    if require("helpers.google_features").enabled "SR_GOOGLE_DRIVE_ENABLED", os.getenv("SR_STAGE")
      google_client_id = os.getenv "SR_GOOGLE_DRIVE_CLIENT_ID"
      if google_client_id and google_client_id\match "^[%w_%-]+%.apps%.googleusercontent%.com$"
        out.googleDriveClientId = google_client_id

    out

  include_js: (...) =>
    for lib in *{...}
      unless type(lib) == "table"
        lib = {lib, "#{lib}.min"}

      path = if config._name == "production" or @params.prod_assets
        lib[2]
      else
        lib[1]

      script type: "text/javascript", src: "/static/#{path}.js?#{buster}"

  google_analytics: =>
    script type: "text/javascript", ->
      raw [[
        if (window.location.hostname != "localhost") {
          (function(i,s,o,g,r,a,m){i['GoogleAnalyticsObject']=r;i[r]=i[r]||function(){
          (i[r].q=i[r].q||[]).push(arguments)},i[r].l=1*new Date();a=s.createElement(o),
          m=s.getElementsByTagName(o)[0];a.async=1;a.src=g;m.parentNode.insertBefore(a,m)
          })(window,document,'script','//www.google-analytics.com/analytics.js','ga');

          ga('create', 'UA-136625-15', 'auto');
          ga('send', 'pageview');
        }
      ]]

