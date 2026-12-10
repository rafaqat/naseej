class MappingApplication < ApplicationRecord
  belongs_to :upload
  belongs_to :element
  belongs_to :mapping_rule
end
