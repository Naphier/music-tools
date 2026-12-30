import Flow from require "lapis.flow"

class FormatterFlow extends Flow
  session: =>
    out = { }
    if @current_user
      out.currentUser = @user @current_user

    out

  user: (user) =>
    {
      id: user.id
      username: user.username
      googleLinked: user.google_sub != nil
      googleCreated: user.google_created == true
      displayName: user.display_name
      defaultDisplayName: if user.google_created then user\default_display_name!
      trainerPreferences: user.trainer_preferences
    }


