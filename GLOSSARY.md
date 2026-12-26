# Inventory API

The API that one shop's warehouse staff use to manage its inventory.

## Language

**Employee**:
A person who works in the shop's warehouse and can log in to the API.
_Avoid_: User, account, member

**Role**:
An Employee's level of access. Every Employee has exactly one: admin, who may also manage Employees, or worker, who may not.
_Avoid_: Permission, group, user type

**Session**:
The period in which one Employee is logged in. It ends when it expires or the Employee logs out.
_Avoid_: Token
